// AI Hand Drawing Video Maker — পুরো কাজ অফলাইনে, কোনো পেইড API ছাড়া।
// ধাপ: ছবির পিক্সেল → (১) ধার/আউটলাইন নির্ণয় (Sobel + গাঢ় রেখা) → (২) পাতলা করা (Zhang-Suen) → (৩) রেখা-পথ ট্রেস
// → (৪) সরল করা (RDP) → (৫) আঁকার ক্রম (আগে বাইরের আউটলাইন, পরে ভেতরের ডিটেইলস) → (৬) সময়-পরিকল্পনা ও ফ্রেম-আকার।
import type { Shape } from "../art/shapes";
import { L, PA, R, G } from "../art/shapes";

export type Pt = [number, number];
export type Extracted = { strokes: Pt[][]; w: number; h: number; outlineCount: number; paint?: Paint; hatch?: Pt[][] };
export type ExtractOpts = { maxSide?: number; detail?: number; fine?: boolean }; // detail 0..1 (বেশি = আরও খুঁটিনাটি রেখা)

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** RGBA → সাদা কাগজে মেশানো ধূসর (০-২৫৫) + স্বচ্ছতা, বক্স-গড়ে ছোট করে */
export function prepare(rgba: Uint8Array | Uint8ClampedArray, W: number, H: number, maxSide: number) {
  const k = Math.min(1, maxSide / Math.max(W, H)), w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k));
  const gray = new Float32Array(w * h), alpha = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * H) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * H) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * W) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * W) / w));
      let g = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const i = (yy * W + xx) * 4, al = rgba[i + 3] / 255, lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
        g += lum * al + 255 * (1 - al); a += al; n++;
      }
      gray[y * w + x] = g / n; alpha[y * w + x] = a / n;
    }
  }
  return { gray, alpha, w, h };
}

function blur3(src: Float32Array, w: number, h: number) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const wt = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1; s += src[yy * w + xx] * wt; n += wt; }
    out[y * w + x] = s / n;
  }
  return out;
}
function sobel(src: Float32Array, w: number, h: number) {
  const mag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = -src[i - w - 1] - 2 * src[i - 1] - src[i + w - 1] + src[i - w + 1] + 2 * src[i + 1] + src[i + w + 1];
    const gy = -src[i - w - 1] - 2 * src[i - w] - src[i - w + 1] + src[i + w - 1] + 2 * src[i + w] + src[i + w + 1];
    mag[i] = Math.hypot(gx, gy) / 4;
  }
  return mag;
}

/** Zhang-Suen পাতলা করা (১-পিক্সেল মোটা রেখা) */
function thin(mask: Uint8Array, w: number, h: number) {
  let changed = true, guard = 0;
  const idx = (x: number, y: number) => y * w + x;
  while (changed && guard++ < 60) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      const del: number[] = [];
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = idx(x, y); if (!mask[i]) continue;
        const p2 = mask[i - w], p3 = mask[i - w + 1], p4 = mask[i + 1], p5 = mask[i + w + 1], p6 = mask[i + w], p7 = mask[i + w - 1], p8 = mask[i - 1], p9 = mask[i - w - 1];
        const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9; if (B < 2 || B > 6) continue;
        const A = (+(!p2 && !!p3)) + (+(!p3 && !!p4)) + (+(!p4 && !!p5)) + (+(!p5 && !!p6)) + (+(!p6 && !!p7)) + (+(!p7 && !!p8)) + (+(!p8 && !!p9)) + (+(!p9 && !!p2));
        if (A !== 1) continue;
        if (pass === 0 ? (p2 && p4 && p6) || (p4 && p6 && p8) : (p2 && p4 && p8) || (p2 && p6 && p8)) continue;
        del.push(i);
      }
      if (del.length) { changed = true; for (const i of del) mask[i] = 0; }
    }
  }
}

const N8: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

/** পাতলা-করা রেখা থেকে পলিলাইন (ক্রমানুসারে বিন্দু) বের করা */
function trace(mask: Uint8Array, w: number, h: number, minLen: number): Pt[][] {
  const seen = new Uint8Array(w * h), out: Pt[][] = [];
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  const deg = (x: number, y: number) => { let n = 0; for (const [dx, dy] of N8) if (on(x + dx, y + dy)) n++; return n; };
  const walk = (sx: number, sy: number) => {
    const pts: Pt[] = [[sx, sy]]; seen[sy * w + sx] = 1; let x = sx, y = sy, dir = -1;
    for (;;) {
      let best = -1, bs = -1;
      for (let d = 0; d < 8; d++) {
        const nx = x + N8[d][0], ny = y + N8[d][1]; if (!on(nx, ny) || seen[ny * w + nx]) continue;
        const straight = dir < 0 ? 0 : 4 - Math.min((d - dir + 8) % 8, (dir - d + 8) % 8); // সোজা এগোনো পছন্দ
        const orth = d % 2 === 0 ? 1 : 0; const sc = straight * 2 + orth;
        if (sc > bs) { bs = sc; best = d; }
      }
      if (best < 0) break;
      x += N8[best][0]; y += N8[best][1]; dir = best; seen[y * w + x] = 1; pts.push([x, y]);
    }
    return pts;
  };
  // আগে প্রান্ত-বিন্দু থেকে, তারপর বাকি (বদ্ধ বৃত্ত)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x] && !seen[y * w + x] && deg(x, y) === 1) { const p = walk(x, y); if (p.length >= minLen) out.push(p); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x] && !seen[y * w + x]) { const p = walk(x, y); if (p.length >= minLen) out.push(p); }
  return out;
}

/** Ramer–Douglas–Peucker সরলীকরণ */
export function rdp(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!; let md = 0, mi = -1;
    const [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / len; if (d > md) { md = d; mi = i; } }
    if (md > eps && mi > 0) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
export const strokeLen = (s: Pt[]) => { let l = 0; for (let i = 1; i < s.length; i++) l += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); return l; };

function gradXY(src: Float32Array, w: number, h: number) {
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h), mag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const a = -src[i - w - 1] - 2 * src[i - 1] - src[i + w - 1] + src[i - w + 1] + 2 * src[i + 1] + src[i + w + 1];
    const b = -src[i - w - 1] - 2 * src[i - w] - src[i - w + 1] + src[i + w - 1] + 2 * src[i + w] + src[i + w + 1];
    gx[i] = a / 4; gy[i] = b / 4; mag[i] = Math.hypot(a, b) / 4;
  }
  return { gx, gy, mag };
}
/** Canny-ধাঁচ: ধারের দিকে সরু করা (NMS) + দুই-স্তরের হিস্টেরেসিস — রঙিন/আঁকা ছবিতেও জট কমায় */
function cannyMask(gray: Float32Array, w: number, h: number, hiP: number, loK: number, floor: number): Uint8Array {
  const { gx, gy, mag } = gradXY(gray, w, h), nms = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, m = mag[i]; if (m < 1) continue;
    const ax = Math.abs(gx[i]), ay = Math.abs(gy[i]); let n1: number, n2: number;
    if (ay <= ax * 0.4142) { n1 = mag[i - 1]; n2 = mag[i + 1]; }
    else if (ay >= ax * 2.4142) { n1 = mag[i - w]; n2 = mag[i + w]; }
    else if (gx[i] * gy[i] > 0) { n1 = mag[i - w - 1]; n2 = mag[i + w + 1]; } else { n1 = mag[i - w + 1]; n2 = mag[i + w - 1]; }
    if (m >= n1 && m >= n2) nms[i] = m;
  }
  const vals = Array.from(nms).filter((v) => v > 0).sort((a, b) => a - b);
  const hi = Math.max(floor, vals.length ? vals[Math.min(vals.length - 1, Math.floor(vals.length * hiP))] : 255), lo = hi * loK;
  const out = new Uint8Array(w * h), q: number[] = [];
  for (let i = 0; i < w * h; i++) if (nms[i] >= hi) { out[i] = 1; q.push(i); }
  while (q.length) { const i = q.pop()!, x = i % w, y = (i / w) | 0; for (const [dx, dy] of N8) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; if (!out[j] && nms[j] >= lo) { out[j] = 1; q.push(j); } } }
  return out;
}
const smooth = (s: Pt[]): Pt[] => (s.length < 5 ? s : s.map((p, i) => (i === 0 || i === s.length - 1 ? p : [(s[i - 1][0] + 2 * p[0] + s[i + 1][0]) / 4, (s[i - 1][1] + 2 * p[1] + s[i + 1][1]) / 4] as Pt)));

/** মূল কাজ: ছবি → আঁকার-ক্রমে সাজানো রেখার তালিকা */
export function extractStrokes(rgba: Uint8Array | Uint8ClampedArray, W: number, H: number, o: ExtractOpts = {}): Extracted {
  const fine = !!o.fine, detail = clamp(o.detail ?? 0.5, 0, 1), { gray, alpha, w, h } = prepare(rgba, W, H, fine ? Math.max(o.maxSide ?? 360, 900) : o.maxSide ?? 360);
  const g = blur3(blur3(gray, w, h), w, h);
  const amag = sobel(blur3(alpha, w, h), w, h); // সিলুয়েট (স্বচ্ছ ছবির বাইরের কিনারা)
  let mask: Uint8Array;
  if (fine) { // "অতি বেশি": কালির রেখার মাঝ-বরাবর একক রেখা (ক্যানির দ্বিগুণ-কিনারা নয়) — পেন-ট্রেসিংয়ের মতো পরিষ্কার
    const local = boxBlur(boxBlur(gray, w, h, Math.max(5, Math.round(Math.max(w, h) / 90))), w, h, 2), thr = 24 - 12 * detail;
    mask = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) mask[i] = local[i] - gray[i] > thr && gray[i] < 205 ? 1 : 0;
  } else mask = cannyMask(g, w, h, 0.94 - 0.2 * detail, 0.45, 9);
  const sil = cannyMask(blur3(alpha, w, h), w, h, 0.5, 0.5, 0.04); // স্বচ্ছ ছবির বাইরের রেখা নিশ্চিত রাখা
  for (let i = 0; i < w * h; i++) if (sil[i]) mask[i] = 1;
  for (let x = 0; x < w; x++) { mask[x] = 0; mask[(h - 1) * w + x] = 0; } for (let y = 0; y < h; y++) { mask[y * w] = 0; mask[y * w + w - 1] = 0; }
  thin(mask, w, h);
  let strokes = trace(mask, w, h, Math.round((fine ? 14 : 22) - (fine ? 9 : 14) * detail)).map((s) => rdp(smooth(s), fine ? 1.3 : 1.1));
  strokes = strokes.filter((s) => s.length >= 2 && strokeLen(s) >= 8);
  const cap = fine ? Math.round(120 + 280 * detail) : Math.round(50 + 170 * detail); // সবচেয়ে লম্বা রেখাগুলো রাখা — ছোট টুকরোর জট বাদ
  if (strokes.length > cap) strokes = strokes.map((s) => ({ s, l: strokeLen(s) })).sort((a, b) => b.l - a.l).slice(0, cap).map((x) => x.s);
  const onSil = (s: Pt[]) => { let c = 0; for (const [x, y] of s) if (amag[Math.round(y) * w + Math.round(x)] * 255 > 40) c++; return c / s.length > 0.5; };
  const lens = strokes.map(strokeLen), sorted = lens.slice().sort((a, b) => b - a), cut = sorted[Math.floor(sorted.length * 0.2)] ?? 0;
  const outline: Pt[][] = [], detailS: Pt[][] = [];
  strokes.forEach((s, i) => (onSil(s) || lens[i] >= cut ? outline : detailS).push(s));
  const order = (arr: Pt[][], start: Pt): Pt[][] => { // সবচেয়ে কাছেরটা আগে (হাতের ভ্রমণ কম)
    const rest = arr.slice(), res: Pt[][] = []; let cur = start;
    while (rest.length) {
      let bi = 0, bd = Infinity, rev = false;
      for (let i = 0; i < rest.length; i++) { const s = rest[i], d1 = Math.hypot(s[0][0] - cur[0], s[0][1] - cur[1]), d2 = Math.hypot(s[s.length - 1][0] - cur[0], s[s.length - 1][1] - cur[1]); if (d1 < bd) { bd = d1; bi = i; rev = false; } if (d2 < bd) { bd = d2; bi = i; rev = true; } }
      const s = rest.splice(bi, 1)[0]; const t = rev ? s.slice().reverse() : s; res.push(t); cur = t[t.length - 1];
    }
    return res;
  };
  const first = order(outline, [0, 0]), second = order(detailS, first.length ? first[first.length - 1][first[first.length - 1].length - 1] : [0, 0]);
  return { strokes: [...first, ...second], w, h, outlineCount: first.length, paint: buildPaint(rgba, W, H), hatch: hatchStrokes(gray, alpha, w, h) };
}


// ---------------- সাদা-কালো পেন্সিল-স্কেচ (ছবি-ফিল্টার; AI নয়) ----------------
const boxBlur = (src: Float32Array, w: number, h: number, r: number): Float32Array => { // দ্রুত বক্স-ব্লার (২ পাস)
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), k = 2 * r + 1;
  for (let y = 0; y < h; y++) { let sum = 0; for (let x = -r; x <= r; x++) sum += src[y * w + clamp(x, 0, w - 1)];
    for (let x = 0; x < w; x++) { tmp[y * w + x] = sum / k; sum += src[y * w + clamp(x + r + 1, 0, w - 1)] - src[y * w + clamp(x - r, 0, w - 1)]; } }
  for (let x = 0; x < w; x++) { let sum = 0; for (let y = -r; y <= r; y++) sum += tmp[clamp(y, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) { out[y * w + x] = sum / k; sum += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x]; } }
  return out;
};
/** রঙিন ছবি → পেন্সিল-স্কেচ (গ্রে → উল্টো → ব্লার → কালার-ডজ + কনট্রাস্ট)। স্বচ্ছ অংশ সাদা। ফল: অস্বচ্ছ RGBA, একই মাপ। */
/** জাপানি-অ্যানিমের মতো সেল-শেডেড কপি (AI নয়, শুধু ছবি-ফিল্টার): কিনারা রেখে রং মসৃণ → উজ্জ্বলতা কয়েক ধাপে ভাগ → রং একটু গাঢ়। */
export function celShade(rgba: Uint8Array | Uint8ClampedArray, W: number, H: number, bands = 5): Uint8Array {
  const n = W * H; let r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = rgba[i * 4 + 3] / 255; r[i] = rgba[i * 4] * a + 255 * (1 - a); g[i] = rgba[i * 4 + 1] * a + 255 * (1 - a); b[i] = rgba[i * 4 + 2] * a + 255 * (1 - a); }
  const R = 2, THR = 54;   // কাছাকাছি রঙের প্রতিবেশীদের গড় (কিনারা পার হয় না)
  for (let it = 0; it < 2; it++) {
    const nr = new Float32Array(n), ng = new Float32Array(n), nb = new Float32Array(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; let sr = 0, sg = 0, sb = 0, c = 0;
      for (let dy = -R; dy <= R; dy++) { const yy = y + dy; if (yy < 0 || yy >= H) continue;
        for (let dx = -R; dx <= R; dx++) { const xx = x + dx; if (xx < 0 || xx >= W) continue; const j = yy * W + xx;
          if (Math.abs(r[j] - r[i]) + Math.abs(g[j] - g[i]) + Math.abs(b[j] - b[i]) < THR) { sr += r[j]; sg += g[j]; sb += b[j]; c++; } } }
      nr[i] = sr / c; ng[i] = sg / c; nb[i] = sb / c;   // c ≥ 1 (নিজে সবসময় যোগ হয়)
    }
    r = nr; g = ng; b = nb;
  }
  const out = new Uint8Array(n * 4), nb1 = Math.max(2, bands);
  for (let i = 0; i < n; i++) {
    const L = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i], Lq = Math.round((L / 255) * nb1) / nb1 * 255, k = (Lq + 6) / (L + 6);
    const m = (v: number) => Math.max(0, Math.min(255, Lq + (v * k - Lq) * 1.3));   // রং ১.৩× গাঢ়
    // রঙহীন অংশ (কাগজ/ধূসর/ছায়া) ধাপে না ভেঙে মসৃণ রাখি, নইলে ধীর গ্রেডিয়েন্টে কুৎসিত ছোপ পড়ে; রঙিন অংশেই সমতল ধাপ
    const sat = Math.max(r[i], g[i], b[i]) - Math.min(r[i], g[i], b[i]), w = Math.max(0, Math.min(1, (sat - 18) / 40));
    out[i * 4] = r[i] + (m(r[i]) - r[i]) * w; out[i * 4 + 1] = g[i] + (m(g[i]) - g[i]) * w; out[i * 4 + 2] = b[i] + (m(b[i]) - b[i]) * w; out[i * 4 + 3] = 255;
  }
  return out;
}
export function pencilSketch(rgba: Uint8Array | Uint8ClampedArray, W: number, H: number, strength = 1): Uint8Array {
  const n = W * H, gray = new Float32Array(n), alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = rgba[i * 4 + 3] / 255, lum = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]; gray[i] = lum * a + 255 * (1 - a); alpha[i] = a; }
  const inv = new Float32Array(n); for (let i = 0; i < n; i++) inv[i] = 255 - gray[i];
  const r = Math.max(2, Math.round(Math.max(W, H) / 120)), b = boxBlur(boxBlur(inv, W, H, r), W, H, r);
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const dodge = Math.min(255, (gray[i] * 255) / Math.max(1, 255 - b[i]));        // রেখা + নরম ছায়া
    const tone = 255 * Math.pow(gray[i] / 255, 1.25);                                 // সামান্য আসল-টোন (শেডিং-এর গভীরতা)
    let v = (0.72 * dodge + 0.28 * tone) / 255; v = clamp((v - 0.06) / 0.88, 0, 1);  // কনট্রাস্ট
    v = Math.pow(v, 1 + 0.55 * strength); const px = Math.round(255 * (alpha[i] < 0.5 ? 1 : v));
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = px; out[i * 4 + 3] = 255;
  }
  return out;
}


// ---------------- পেন্সিলের হ্যাচিং (ছায়া ভরার তির্যক দাগ) ----------------
/** ছবির গাঢ়তা থেকে কর্ণ-দাগ: হালকা ছায়ায় ১ দিক, গাঢ়ে ক্রস, আরও গাঢ়ে আড়াআড়ি। পাশের দাগ জুড়ে জিগজ্যাগ কলম-টান। AI নয়। */
export function hatchStrokes(gray: Float32Array, alpha: Float32Array, w: number, h: number): Pt[][] {
  const vals: number[] = []; for (let i = 0; i < w * h; i += 3) if (alpha[i] > 0.5) vals.push(gray[i]); vals.sort((a, b) => a - b);
  const bg = vals.length ? vals[Math.floor(vals.length * 0.9)] : 240, tone = boxBlur(gray, w, h, 1);
  const passes: { thr: number; dir: 0 | 1 | 2 }[] = [{ thr: bg - 48, dir: 0 }, { thr: bg - 105, dir: 1 }, { thr: bg - 150, dir: 2 }];
  let sp = Math.max(4, Math.round(Math.max(w, h) / 110)), out: Pt[][] = [];
  for (let attempt = 0; attempt < 4; attempt++, sp = Math.round(sp * 1.35)) {
    out = []; let pts = 0;
    for (const { thr, dir } of passes) {
      let chain: Pt[] | null = null; const flush = () => { if (chain && chain.length >= 2) { out.push(chain); pts += chain.length; } chain = null; };
      const lines = dir === 2 ? Math.ceil(h / sp) : Math.ceil((w + h) / sp);
      for (let k = 0; k < lines; k++) {
        const c = k * sp, runs: [Pt, Pt][] = []; let a: Pt | null = null, last: Pt | null = null, gap = 0;
        const pt = (t: number): Pt => (dir === 0 ? [t, c - t] : dir === 1 ? [t, t - (c - h)] : [t, c]);
        const lo = dir === 0 ? Math.max(0, c - (h - 1)) : dir === 1 ? Math.max(0, c - h) : 0, hi = dir === 0 ? Math.min(w - 1, c) : dir === 1 ? Math.min(w - 1, c - 1) : w - 1;
        for (let t = lo; t <= hi; t++) {
          const [x, y] = pt(t); if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const dark = alpha[y * w + x] > 0.5 && tone[y * w + x] < thr;
          if (dark) { if (!a) a = [x, y]; last = [x, y]; gap = 0; } else if (a && ++gap > 2) { if (Math.hypot(last![0] - a[0], last![1] - a[1]) >= sp) runs.push([a, last!]); a = null; }
        }
        if (a && Math.hypot(last![0] - a[0], last![1] - a[1]) >= sp) runs.push([a, last!]);
        for (const [p0, p1] of runs) { // পাশের দাগের সঙ্গে জিগজ্যাগে জোড়া
          if (chain) { const e = chain[chain.length - 1], d0 = Math.hypot(e[0] - p0[0], e[1] - p0[1]), d1 = Math.hypot(e[0] - p1[0], e[1] - p1[1]);
            if (Math.min(d0, d1) <= 2.6 * sp) { chain.push(...(d0 <= d1 ? [p0, p1] : [p1, p0])); continue; } flush(); }
          chain = [p0, p1];
        }
        if (!runs.length) flush();
      }
      flush();
    }
    if (pts <= 7000) break;
  }
  return out;
}

// ---------------- রঙ-এলাকা (অংশ ধরে রঙ ভরার জন্য) ----------------
/** runs: [সারি, শুরু-ঘর, শেষ-ঘর(বাদে), বাঁ→ডান?] — আঁকার ক্রমে; cum[i] = আগের সব রানের মোট ঘর */
export type Paint = { cols: number; rows: number; runs: [number, number, number, boolean][]; cum: number[]; N: number; regions: number };

/** ছবিকে ছোট ঘরে ভেঙে রঙ-গুচ্ছ (k-means) → সংলগ্ন একরঙা এলাকা → এলাকা ধরে (বড় আগে, পেছনের জমি শেষে) সারি-বাঁকা ক্রম */
export function buildPaint(rgba: Uint8Array | Uint8ClampedArray, W: number, H: number, K = 10): Paint {
  const cs = Math.max(W, H) / 60, cols = Math.max(4, Math.round(W / cs)), rows = Math.max(4, Math.round(H / cs));
  const n = cols * rows, col = new Float32Array(n * 3), act = new Uint8Array(n);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = Math.floor((c * W) / cols), x1 = Math.max(x0 + 1, Math.floor(((c + 1) * W) / cols)), y0 = Math.floor((r * H) / rows), y1 = Math.max(y0 + 1, Math.floor(((r + 1) * H) / rows));
    let R = 0, G = 0, B = 0, A = 0, cnt = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = (y * W + x) * 4, a = rgba[i + 3] / 255; R += rgba[i] * a; G += rgba[i + 1] * a; B += rgba[i + 2] * a; A += a; cnt++; }
    const i = r * cols + c; if (A / cnt > 0.35 && A > 0) { act[i] = 1; col[i * 3] = R / A; col[i * 3 + 1] = G / A; col[i * 3 + 2] = B / A; }
  }
  const pts: number[] = []; for (let i = 0; i < n; i++) if (act[i]) pts.push(i);
  const lab = new Int16Array(n).fill(-1);
  if (pts.length) {
    const k = Math.min(K, pts.length), cen: number[][] = [];
    const d2 = (i: number, c: number[]) => (col[i * 3] - c[0]) ** 2 + (col[i * 3 + 1] - c[1]) ** 2 + (col[i * 3 + 2] - c[2]) ** 2;
    cen.push([col[pts[0] * 3], col[pts[0] * 3 + 1], col[pts[0] * 3 + 2]]);
    while (cen.length < k) { let bi = -1, bd = -1; for (const i of pts) { let m = Infinity; for (const c of cen) m = Math.min(m, d2(i, c)); if (m > bd) { bd = m; bi = i; } } if (bd < 150) break; cen.push([col[bi * 3], col[bi * 3 + 1], col[bi * 3 + 2]]); }
    for (let it = 0; it < 12; it++) {
      const sum = cen.map(() => [0, 0, 0, 0]);
      for (const i of pts) { let b = 0, bd = Infinity; for (let j = 0; j < cen.length; j++) { const d = d2(i, cen[j]); if (d < bd) { bd = d; b = j; } } lab[i] = b; sum[b][0] += col[i * 3]; sum[b][1] += col[i * 3 + 1]; sum[b][2] += col[i * 3 + 2]; sum[b][3]++; }
      cen.forEach((c, j) => { if (sum[j][3]) { c[0] = sum[j][0] / sum[j][3]; c[1] = sum[j][1] / sum[j][3]; c[2] = sum[j][2] / sum[j][3]; } });
    }
  }
  // সংলগ্ন একই-গুচ্ছ ঘর = এক এলাকা
  const reg = new Int32Array(n).fill(-1), regions: { cells: number[]; border: number }[] = [];
  for (const s0 of pts) {
    if (reg[s0] >= 0) continue; const id = regions.length, cells: number[] = [], q = [s0]; reg[s0] = id; let border = 0;
    while (q.length) { const i = q.pop()!; cells.push(i); const r = (i / cols) | 0, c = i % cols; if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) border++;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue; const j = rr * cols + cc; if (act[j] && reg[j] < 0 && lab[j] === lab[s0]) { reg[j] = id; q.push(j); } } }
    regions.push({ cells, border });
  }
  const isBg = (g: { cells: number[]; border: number }) => g.border >= 0.12 * 2 * (cols + rows) && g.cells.length >= 0.05 * pts.length;
  const order = regions.slice().sort((a, b) => (+isBg(a) - +isBg(b)) || b.cells.length - a.cells.length || a.cells[0] - b.cells[0]);
  const runs: [number, number, number, boolean][] = [], cum: number[] = []; let tot = 0;
  for (const g of order) {
    const byRow = new Map<number, number[]>(); for (const i of g.cells) { const r = (i / cols) | 0; (byRow.get(r) ?? byRow.set(r, []).get(r)!).push(i % cols); }
    let k = 0;
    for (const r of Array.from(byRow.keys()).sort((a, b) => a - b)) {
      const cs2 = byRow.get(r)!.sort((a, b) => a - b), rr: [number, number][] = []; let a = cs2[0], b = a + 1;
      for (let j = 1; j < cs2.length; j++) { if (cs2[j] === b) b++; else { rr.push([a, b]); a = cs2[j]; b = a + 1; } } rr.push([a, b]);
      const ltr = k % 2 === 0; if (!ltr) rr.reverse(); k++;
      for (const [c0, c1] of rr) { runs.push([r, c0, c1, ltr]); cum.push(tot); tot += c1 - c0; }
    }
  }
  return { cols, rows, runs, cum, N: tot, regions: order.length };
}

// ---------------- সময়-পরিকল্পনা ----------------
export type Speed = "slow" | "normal" | "fast";
export type PaperBg = "paper" | "notebook" | "canvas";
export type Ink = "black" | "blue";
export type Mode = "hand" | "auto";
export type Style = "color" | "bw" | "anime"; // color = রেখা + রঙ ভরা; bw = রেখা + সাদা-কালো পেন্সিল; anime = রেখা + সেল-শেডেড অ্যানিমে রং
export type DrawSettings = { seconds: number; speed: Speed; bg: PaperBg; ink: Ink; pen: number; mode: Mode; style: Style };
export const DEFAULTS: DrawSettings = { seconds: 30, speed: "normal", bg: "paper", ink: "black", pen: 3, mode: "hand", style: "color" };
const DRAW_FRAC: Record<Speed, number> = { slow: 0.55, normal: 0.46, fast: 0.36 };   // রেখা আঁকার অংশ
const PAINT_FRAC: Record<Speed, number> = { slow: 0.34, normal: 0.34, fast: 0.3 };  // রঙ-ভরা (সারি ধরে মূল ছবি ফোটা)

export type Plan = {
  strokes: Pt[][]; hatchFrom: number; w: number; h: number; seconds: number; drawEnd: number; revealEnd: number;
  paintStart: number; paintEnd: number; rows: number; paint: Paint;
  starts: number[]; ends: number[]; travelStart: number[]; // প্রতিটি রেখার আঁকা শুরু/শেষ সময় এবং আগে হাত-ভ্রমণ শুরু
  box: { x: number; y: number; w: number; h: number }; // মঞ্চে (1280×720) ছবির জায়গা
};
export const STAGE_W = 1280, STAGE_H = 720;

export function buildPlan(ex0: Extracted, st: DrawSettings): Plan {
  const hatchOn = st.style === "bw" && !!ex0.hatch?.length, ex: Extracted = hatchOn ? { ...ex0, strokes: [...ex0.strokes, ...ex0.hatch!] } : ex0, hatchFrom = hatchOn ? ex0.strokes.length : ex0.strokes.length;
  const n = ex.strokes.length, drawT = st.seconds * DRAW_FRAC[st.speed];
  const sc = Math.min((STAGE_W - 200) / ex.w, (STAGE_H - 110) / ex.h);
  const box = { w: ex.w * sc, h: ex.h * sc, x: (STAGE_W - ex.w * sc) / 2, y: (STAGE_H - ex.h * sc) / 2 };
  // ওজন: আঁকার দৈর্ঘ্য + কলম তোলা-ভ্রমণ (দূরত্বের সামান্য অংশ + স্থির বিরতি)
  const dw: number[] = [], tw: number[] = []; let prev: Pt = [0, 0];
  for (let i = 0; i < n; i++) { const s = ex.strokes[i]; tw.push(3 + 0.1 * Math.hypot(s[0][0] - prev[0], s[0][1] - prev[1])); dw.push(strokeLen(s)); prev = s[s.length - 1]; }
  const total = dw.reduce((a, b) => a + b, 0) + tw.reduce((a, b) => a + b, 0) || 1, k = drawT / total;
  const starts: number[] = [], ends: number[] = [], travelStart: number[] = []; let t = 0.4; // শুরুতে কলম কাগজে ছোঁয়ার সময়
  const kk = (drawT - 0.4) / total;
  for (let i = 0; i < n; i++) { travelStart.push(t); t += tw[i] * kk; starts.push(t); t += dw[i] * kk; ends.push(t); }
  void k;
  const drawEnd = n ? ends[n - 1] : 0.4, paintStart = drawEnd + 0.3, paintEnd = Math.min(st.seconds * 0.94, paintStart + Math.max(1.5, st.seconds * PAINT_FRAC[st.speed])), revealEnd = paintEnd;
  const paint: Paint = ex.paint ?? { cols: 1, rows: 1, runs: [], cum: [], N: 0, regions: 0 }, rows = paint.rows;
  return { strokes: ex.strokes, hatchFrom, w: ex.w, h: ex.h, seconds: st.seconds, drawEnd, revealEnd, paintStart, paintEnd, rows, paint, starts, ends, travelStart, box };
}

export type Pos = { done: number; partial: Pt[] | null; tip: Pt | null; down: boolean };
/** t সময়ে: কয়টি রেখা সম্পূর্ণ, চলমান রেখার আংশিক বিন্দু, কলমের ডগা কোথায় */
export function posAt(p: Plan, t: number): Pos {
  const n = p.strokes.length; if (!n) return { done: 0, partial: null, tip: null, down: false };
  if (t >= p.ends[n - 1]) return { done: n, partial: null, tip: p.strokes[n - 1][p.strokes[n - 1].length - 1], down: false };
  // বাইনারি সার্চ: প্রথম রেখা যার শেষ > t
  let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (p.ends[m] > t) hi = m; else lo = m + 1; }
  const i = lo, s = p.strokes[i];
  if (t < p.starts[i]) { // কলম তুলে পরের রেখার শুরুতে যাচ্ছে
    const from: Pt = i === 0 ? [p.w * 0.1, p.h * 0.02] : p.strokes[i - 1][p.strokes[i - 1].length - 1];
    const u = clamp((t - p.travelStart[i]) / Math.max(1e-6, p.starts[i] - p.travelStart[i]), 0, 1), e = u * u * (3 - 2 * u);
    return { done: i, partial: null, tip: [from[0] + (s[0][0] - from[0]) * e, from[1] + (s[0][1] - from[1]) * e], down: false };
  }
  const total = strokeLen(s), want = total * clamp((t - p.starts[i]) / Math.max(1e-6, p.ends[i] - p.starts[i]), 0, 1);
  const part: Pt[] = [s[0]]; let acc = 0, tip: Pt = s[0];
  for (let j = 1; j < s.length; j++) {
    const d = Math.hypot(s[j][0] - s[j - 1][0], s[j][1] - s[j - 1][1]);
    if (acc + d >= want) { const u = d ? (want - acc) / d : 0; tip = [s[j - 1][0] + (s[j][0] - s[j - 1][0]) * u, s[j - 1][1] + (s[j][1] - s[j - 1][1]) * u]; part.push(tip); break; }
    acc += d; part.push(s[j]); tip = s[j];
  }
  return { done: i, partial: part, tip, down: true };
}

// ---------------- আঁকা: কাগজ, রেখা, হাত ও কলম ----------------
export const INK: Record<Ink, string> = { black: "#17171c", blue: "#1b3fa8" };

export function paperShapes(bg: PaperBg): Shape[] {
  if (bg === "notebook") {
    const s: Shape[] = [R(0, 0, STAGE_W, STAGE_H, "#fdfdf7")];
    for (let y = 70; y < STAGE_H; y += 36) s.push(L(0, y, STAGE_W, y, 1.6, "#8fb8e0", 0.85));
    s.push(L(96, 0, 96, STAGE_H, 2, "#e07a7a", 0.8));
    for (let y = 90; y < STAGE_H; y += 200) s.push({ t: "circle", x: 40, y, r: 9, fill: "#cfd3da" });
    return s;
  }
  if (bg === "canvas") {
    const s: Shape[] = [R(0, 0, STAGE_W, STAGE_H, "#e9dcc3")];
    for (let x = 0; x < STAGE_W; x += 8) s.push(L(x, 0, x, STAGE_H, 1.2, "#8a6f45", 0.07));
    for (let y = 0; y < STAGE_H; y += 8) s.push(L(0, y, STAGE_W, y, 1.2, "#8a6f45", 0.07));
    s.push(G(0, 0, STAGE_W, STAGE_H, "#ffffff00", "#00000022")); return s;
  }
  return [R(0, 0, STAGE_W, STAGE_H, "#fbfaf5"), G(0, 0, STAGE_W, STAGE_H, "#ffffff00", "#0000001a")];
}

const toStage = (p: Plan, [x, y]: Pt): Pt => [p.box.x + (x / p.w) * p.box.w, p.box.y + (y / p.h) * p.box.h];
const r1 = (v: number) => Math.round(v * 10) / 10;
const pathD = (p: Plan, ss: Pt[][]) => { // মসৃণ বাঁকা রেখা: মধ্যবিন্দু ধরে Q-বক্ররেখা
  let d = "";
  for (const s of ss) {
    const q = s.map((pt) => toStage(p, pt)); if (q.length < 2) continue; d += `M${r1(q[0][0])} ${r1(q[0][1])}`;
    for (let i = 1; i < q.length - 1; i++) d += `Q${r1(q[i][0])} ${r1(q[i][1])} ${r1((q[i][0] + q[i + 1][0]) / 2)} ${r1((q[i][1] + q[i + 1][1]) / 2)}`;
    d += `L${r1(q[q.length - 1][0])} ${r1(q[q.length - 1][1])}`;
  }
  return d;
};
export const inkShapes = (p: Plan, ss: Pt[][], ink: Ink, pen: number): Shape[] => (ss.length ? [PA(pathD(p, ss), undefined, INK[ink], pen)] : []);
const hatchShapes = (p: Plan, ss: Pt[][], pen: number): Shape[] => (ss.length ? [PA(pathD(p, ss), undefined, "#52525c", Math.max(1.1, pen * 0.45))] : []);
/** রেখা [a,b) — আউটলাইন গাঢ়, হ্যাচিং (hatchFrom থেকে) হালকা সরু পেন্সিল-দাগ */
export const inkRange = (p: Plan, a: number, b: number, st: DrawSettings): Shape[] => [...inkShapes(p, p.strokes.slice(a, Math.min(b, p.hatchFrom)), st.ink, st.pen), ...hatchShapes(p, p.strokes.slice(Math.max(a, p.hatchFrom), b), st.pen)];

/** কলম + হাত (বাস্তবের মতো হাত নয়, বিশদ কার্টুন-হাত)। tip = ডগার মঞ্চ-স্থানাঙ্ক */
export function handShapes(tip: Pt, down: boolean, t: number, ink: Ink, pen: number, away = 0): Shape[] {
  const lift = down ? 0 : 16 + 4 * Math.sin(t * 9), jit = down ? Math.sin(t * 38) * 0.8 : 0;
  const tx = tip[0] + jit + away, ty = tip[1] - lift;
  const ang = (-62 * Math.PI) / 180, ux = Math.cos(ang), uy = Math.sin(ang); // কলম ডগা থেকে ডান-উপরে
  const at = (d: number): Pt => [tx + ux * d, ty + uy * d];
  const s: Shape[] = [];
  if (down) s.push({ t: "ellipse", x: tip[0] + 6 + away, y: tip[1] + 6, rx: 22, ry: 6, fill: "#000000", op: 0.12 });
  else s.push({ t: "ellipse", x: tip[0] + 14 + away, y: tip[1] + 18, rx: 24, ry: 7, fill: "#000000", op: 0.08 });
  const skin = "#e8b98f", skinD = "#b9794c", sleeve = "#35557d", cuff = "#f3f4f6";
  const g = at(64), body = ink === "blue" ? "#2450c8" : "#26262d";
  const palm: Pt = [g[0] + 30, g[1] + 34], wr: Pt = [palm[0] + 40, palm[1] + 44];
  // হাতা (সরু) ও কব্জি পর্দার বাইরে পর্যন্ত
  s.push(L(wr[0] + 36, wr[1] + 36, wr[0] + 440, wr[1] + 440, 104, sleeve), L(wr[0] + 14, wr[1] + 14, wr[0] + 54, wr[1] + 54, 92, cuff), L(palm[0], palm[1], wr[0] + 14, wr[1] + 14, 64, skin));
  // কলম
  s.push(L(at(26)[0], at(26)[1], at(176)[0], at(176)[1], 15, "#101015", 0.25), L(at(26)[0], at(26)[1], at(176)[0], at(176)[1], 12, body), L(at(34)[0], at(34)[1], at(168)[0], at(168)[1], 3, "#ffffff", 0.35), L(at(158)[0], at(158)[1], at(176)[0], at(176)[1], 13, "#b9bcc6"));
  s.push(L(tx, ty, at(26)[0], at(26)[1], Math.max(3, pen + 1), "#d8d2c4"), L(tx, ty, at(9)[0], at(9)[1], Math.max(2, pen * 0.7), INK[ink]));
  // তালু ও আঙুল (কলম ধরা): তর্জনী উপরে, বুড়ো আঙুল পাশে, বাকিগুলো কলমের নিচ দিয়ে মুড়ে
  s.push({ t: "ellipse", x: palm[0], y: palm[1], rx: 36, ry: 28, fill: skin });
  s.push(L(palm[0] - 6, palm[1] - 10, at(46)[0] + 4, at(46)[1] + 2, 19, skin), L(palm[0] - 6, palm[1] - 10, at(46)[0] + 4, at(46)[1] + 2, 19, skinD, 0.12));
  s.push(L(palm[0] - 14, palm[1] + 6, at(74)[0] - 2, at(74)[1] + 4, 17, skin));
  for (let i = 0; i < 3; i++) { const c = at(40 + i * 14); s.push({ t: "circle", x: c[0] + 12, y: c[1] + 18 + i * 3, r: 9.5, fill: skin }, { t: "circle", x: c[0] + 12, y: c[1] + 18 + i * 3, r: 9.5, stroke: skinD, sw: 1.2, op: 0.5 }); }
  return s;
}

export type FrameOpts = { st: DrawSettings; imgKey: string; imgW: number; imgH: number; baked?: number; bakedRuns?: number };
/** রঙ-ভরার অবস্থা: কয়টি রান সম্পূর্ণ, চলমান রানের কত অংশ, কলম কোথায় */
export function paintAt(p: Plan, t: number) {
  const P = p.paint, u = clamp((t - p.paintStart) / Math.max(1e-6, p.paintEnd - p.paintStart), 0, 1), cells = u * P.N, nr = P.runs.length;
  let lo = 0, hi = nr; while (lo < hi) { const m = (lo + hi) >> 1; if (P.cum[m] <= cells) lo = m + 1; else hi = m; } // প্রথম রান যার শুরু > cells
  const idx = Math.max(0, lo - 1), run = P.runs[idx];
  if (!run) return { runs: 0, idx: 0, frac: 1, tip: [p.box.x, p.box.y] as Pt, done: true };
  const len = run[2] - run[1], frac = u >= 1 ? 1 : clamp((cells - P.cum[idx]) / len, 0, 1), cwS = p.box.w / P.cols, chS = p.box.h / P.rows;
  const cx = p.box.x + (run[3] ? run[1] + frac * len : run[2] - frac * len) * cwS, cy = p.box.y + (run[0] + 0.5) * chS;
  return { runs: u >= 1 ? nr : idx, idx, frac, tip: [cx, cy] as Pt, done: u >= 1 };
}
/** রঙ-ভরা রান [from,to) → ছবির কাটা-অংশ (img) আকার */
export function paintShapes(p: Plan, o: { imgKey: string; imgW: number; imgH: number }, from: number, to: number, partial?: { idx: number; frac: number }): Shape[] {
  const P = p.paint, B = p.box, cwI = o.imgW / P.cols, chI = o.imgH / P.rows, out: Shape[] = [];
  const mk = (r: number, xa: number, xb: number): Shape => { // xa,xb ঘর-একক
    const u = Math.max(0, Math.floor(xa * cwI)), pw = Math.max(1, Math.min(o.imgW - u, Math.ceil(xb * cwI) - u + 1)), v = Math.max(0, Math.floor(r * chI)), ph = Math.max(1, Math.min(o.imgH - v, Math.ceil(chI) + 1));
    return { t: "img", k: o.imgKey, u, v, pw, ph, x: B.x + (u / o.imgW) * B.w, y: B.y + (v / o.imgH) * B.h, w: (pw / o.imgW) * B.w, h: (ph / o.imgH) * B.h, e: 0, f: 0, r: 0, s: 1 };
  };
  for (let i = from; i < Math.min(to, P.runs.length); i++) out.push(mk(P.runs[i][0], P.runs[i][1], P.runs[i][2]));
  if (partial && P.runs[partial.idx] && partial.frac > 0.01) { const [r, c0, c1, ltr] = P.runs[partial.idx], len = c1 - c0; out.push(ltr ? mk(r, c0, c0 + partial.frac * len) : mk(r, c1 - partial.frac * len, c1)); }
  return out;
}
/** এক ফ্রেমের আকার-তালিকা (কাগজ বাদে, বাকি সব)। baked = কাগজের সঙ্গে আগেই আঁকা রেখার সংখ্যা */
export function frameShapes(p: Plan, t: number, o: FrameOpts): Shape[] {
  const { st } = o, pos = posAt(p, t), out: Shape[] = [], B = p.box;
  out.push(...inkRange(p, o.baked ?? 0, pos.done, st));
  if (pos.partial && pos.partial.length > 1) out.push(...(pos.done >= p.hatchFrom ? hatchShapes(p, [pos.partial], st.pen) : inkShapes(p, [pos.partial], st.ink, st.pen)));
  let handTip: Pt | null = null, down = false;
  if (t >= p.paintEnd) out.push({ t: "img", k: o.imgKey, u: 0, v: 0, pw: o.imgW, ph: o.imgH, x: B.x, y: B.y, w: B.w, h: B.h, e: 0, f: 0, r: 0, s: 1 }); // সম্পূর্ণ মূল ছবি (অপরিবর্তিত)
  else if (t >= p.paintStart) {
    const pa = paintAt(p, t);
    out.push(...paintShapes(p, o, o.bakedRuns ?? 0, pa.idx, pa.done ? undefined : { idx: pa.idx, frac: pa.frac }));
    handTip = pa.tip; down = true;
  } else if (pos.tip) { handTip = toStage(p, pos.tip); down = pos.down; }
  if (st.mode === "hand" && handTip) {
    const exit = clamp((t - p.paintEnd) / 0.8, 0, 1), away = exit * exit * 900;
    if (away < 800) out.push(...handShapes(handTip, down, t, st.ink, st.pen, away));
  }
  return out;
}
export const doneAt = (p: Plan, t: number) => posAt(p, t).done;
/** t সময়ে কয়টি রঙ-রান সম্পূর্ণ (এক্সপোর্টে কাগজের সঙ্গে আগে-থেকে-আঁকার জন্য) */
export const paintRunsAt = (p: Plan, t: number) => (t < p.paintStart ? 0 : t >= p.paintEnd ? p.paint.runs.length : paintAt(p, t).idx);
/** কাগজ + প্রথম n রেখা + প্রথম m রঙ-রান একসঙ্গে (এক্সপোর্টের স্থির পটভূমি) */
export const bakedBackdrop = (p: Plan, st: DrawSettings, o: { imgKey: string; imgW: number; imgH: number }, nStrokes: number, nRuns: number): Shape[] => [...paperShapes(st.bg), ...inkRange(p, 0, nStrokes, st), ...paintShapes(p, o, 0, nRuns)];
