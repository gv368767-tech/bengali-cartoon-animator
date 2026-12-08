// AI Hand Drawing Video Maker — পুরো কাজ অফলাইনে, কোনো পেইড API ছাড়া।
// ধাপ: ছবির পিক্সেল → (১) ধার/আউটলাইন নির্ণয় (Sobel + গাঢ় রেখা) → (২) পাতলা করা (Zhang-Suen) → (৩) রেখা-পথ ট্রেস
// → (৪) সরল করা (RDP) → (৫) আঁকার ক্রম (আগে বাইরের আউটলাইন, পরে ভেতরের ডিটেইলস) → (৬) সময়-পরিকল্পনা ও ফ্রেম-আকার।
import type { Shape } from "../art/shapes";
import { L, PA, R, G } from "../art/shapes";

export type Pt = [number, number];
export type Extracted = { strokes: Pt[][]; w: number; h: number; outlineCount: number };
export type ExtractOpts = { maxSide?: number; detail?: number }; // detail 0..1 (বেশি = আরও খুঁটিনাটি রেখা)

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
  const detail = clamp(o.detail ?? 0.5, 0, 1), { gray, alpha, w, h } = prepare(rgba, W, H, o.maxSide ?? 360);
  const g = blur3(blur3(gray, w, h), w, h);
  const amag = sobel(blur3(alpha, w, h), w, h); // সিলুয়েট (স্বচ্ছ ছবির বাইরের কিনারা)
  const mask = cannyMask(g, w, h, 0.94 - 0.2 * detail, 0.45, 9);
  const sil = cannyMask(blur3(alpha, w, h), w, h, 0.5, 0.5, 0.04); // স্বচ্ছ ছবির বাইরের রেখা নিশ্চিত রাখা
  for (let i = 0; i < w * h; i++) if (sil[i]) mask[i] = 1;
  for (let x = 0; x < w; x++) { mask[x] = 0; mask[(h - 1) * w + x] = 0; } for (let y = 0; y < h; y++) { mask[y * w] = 0; mask[y * w + w - 1] = 0; }
  thin(mask, w, h);
  let strokes = trace(mask, w, h, Math.round(22 - 14 * detail)).map((s) => rdp(smooth(s), 1.1));
  strokes = strokes.filter((s) => s.length >= 2 && strokeLen(s) >= 8);
  const cap = Math.round(50 + 170 * detail); // সবচেয়ে লম্বা রেখাগুলো রাখা — ছোট টুকরোর জট বাদ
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
  return { strokes: [...first, ...second], w, h, outlineCount: first.length };
}

// ---------------- সময়-পরিকল্পনা ----------------
export type Speed = "slow" | "normal" | "fast";
export type PaperBg = "paper" | "notebook" | "canvas";
export type Ink = "black" | "blue";
export type Mode = "hand" | "auto";
export type DrawSettings = { seconds: number; speed: Speed; bg: PaperBg; ink: Ink; pen: number; mode: Mode };
export const DEFAULTS: DrawSettings = { seconds: 30, speed: "normal", bg: "paper", ink: "black", pen: 3, mode: "hand" };
const DRAW_FRAC: Record<Speed, number> = { slow: 0.55, normal: 0.46, fast: 0.36 };   // রেখা আঁকার অংশ
const PAINT_FRAC: Record<Speed, number> = { slow: 0.34, normal: 0.34, fast: 0.3 };  // রঙ-ভরা (সারি ধরে মূল ছবি ফোটা)

export type Plan = {
  strokes: Pt[][]; w: number; h: number; seconds: number; drawEnd: number; revealEnd: number;
  paintStart: number; paintEnd: number; rows: number;
  starts: number[]; ends: number[]; travelStart: number[]; // প্রতিটি রেখার আঁকা শুরু/শেষ সময় এবং আগে হাত-ভ্রমণ শুরু
  box: { x: number; y: number; w: number; h: number }; // মঞ্চে (1280×720) ছবির জায়গা
};
export const STAGE_W = 1280, STAGE_H = 720;

export function buildPlan(ex: Extracted, st: DrawSettings): Plan {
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
  const rows = clamp(Math.round(box.h / 36), 8, 24);
  return { strokes: ex.strokes, w: ex.w, h: ex.h, seconds: st.seconds, drawEnd, revealEnd, paintStart, paintEnd, rows, starts, ends, travelStart, box };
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

export type FrameOpts = { st: DrawSettings; imgKey: string; imgW: number; imgH: number; baked?: number };
/** রঙ-ভরার অবস্থা: কয় সারি সম্পূর্ণ, চলমান সারির কত অংশ, কলম কোথায় (ডানে-বাঁয়ে বাঁকা পথে) */
export function paintAt(p: Plan, t: number) {
  const u = clamp((t - p.paintStart) / Math.max(1e-6, p.paintEnd - p.paintStart), 0, 1), x = u * p.rows, full = Math.min(p.rows, Math.floor(x)), frac = full >= p.rows ? 1 : x - full;
  const ltr = full % 2 === 0, row = Math.min(p.rows - 1, full), cx = p.box.x + (ltr ? frac : 1 - frac) * p.box.w, cy = p.box.y + ((row + 0.5) / p.rows) * p.box.h;
  return { full, frac, ltr, tip: [cx, cy] as Pt, done: u >= 1 };
}
/** এক ফ্রেমের আকার-তালিকা (কাগজ বাদে, বাকি সব)। baked = কাগজের সঙ্গে আগেই আঁকা রেখার সংখ্যা */
export function frameShapes(p: Plan, t: number, o: FrameOpts): Shape[] {
  const { st } = o, pos = posAt(p, t), out: Shape[] = [], B = p.box;
  out.push(...inkShapes(p, p.strokes.slice(o.baked ?? 0, pos.done), st.ink, st.pen));
  if (pos.partial && pos.partial.length > 1) out.push(...inkShapes(p, [pos.partial], st.ink, st.pen));
  let handTip: Pt | null = null, down = false;
  if (t >= p.paintEnd) out.push({ t: "img", k: o.imgKey, u: 0, v: 0, pw: o.imgW, ph: o.imgH, x: B.x, y: B.y, w: B.w, h: B.h, e: 0, f: 0, r: 0, s: 1 }); // সম্পূর্ণ মূল ছবি (অপরিবর্তিত)
  else if (t >= p.paintStart) {
    const pa = paintAt(p, t), rh = o.imgH / p.rows, rb = B.h / p.rows;
    for (let r = 0; r < pa.full; r++) { const v = Math.floor(r * rh), ph = Math.min(o.imgH - v, Math.ceil(rh) + 1); out.push({ t: "img", k: o.imgKey, u: 0, v, pw: o.imgW, ph, x: B.x, y: B.y + r * rb, w: B.w, h: (ph / o.imgH) * B.h, e: 0, f: 0, r: 0, s: 1 }); }
    if (pa.full < p.rows && pa.frac > 0.004) {
      const v = Math.floor(pa.full * rh), ph = Math.min(o.imgH - v, Math.ceil(rh) + 1), pw = Math.max(1, Math.round(pa.frac * o.imgW)), u = pa.ltr ? 0 : o.imgW - pw;
      out.push({ t: "img", k: o.imgKey, u, v, pw, ph, x: B.x + (u / o.imgW) * B.w, y: B.y + pa.full * rb, w: (pw / o.imgW) * B.w, h: (ph / o.imgH) * B.h, e: 0, f: 0, r: 0, s: 1 });
    }
    handTip = pa.tip; down = true;
  } else if (pos.tip) { handTip = toStage(p, pos.tip); down = pos.down; }
  if (st.mode === "hand" && handTip) {
    const exit = clamp((t - p.paintEnd) / 0.8, 0, 1), away = exit * exit * 900;
    if (away < 800) out.push(...handShapes(handTip, down, t, st.ink, st.pen, away));
  }
  return out;
}
export const doneAt = (p: Plan, t: number) => posAt(p, t).done;
