// যেকোনো ছবি (মূর্তি, বস্তু, ছবি) → রিলিফ/মাটির-ভাস্কর্য 3D মেশ। কোনো AI নেই: রং থেকে সিলুয়েট, দূরত্ব-রূপান্তরে গোল পুরুত্ব,
// উজ্জ্বলতার স্থানীয় পার্থক্য থেকে খোদাই-ডিটেইল। পেছনের দিক অনুমান (মসৃণ)। সত্যিকারের স্ক্যান নয়।
import type { Char3D } from "./mesh3d";
import { bleed, distanceInside, maskedBlur } from "./mesh3d";

export type ReliefOpts = { smooth?: number; maxSide?: number; maxTris?: number; depth?: number; detail?: number; heightM?: number; half?: boolean }; // half = শুধু সামনের ১৮০° (পেছন সমতল): ত্রিভুজ ও টেক্সচার-পিক্সেল সবই সামনে

function downscale(px: Uint8Array, SW: number, SH: number, W: number, H: number): Uint8Array {
  if (W === SW && H === SH) return new Uint8Array(px);
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) { const y0 = Math.floor((y * SH) / H), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * SH) / H));
    for (let x = 0; x < W; x++) { const x0 = Math.floor((x * SW) / W), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * SW) / W)); let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1 && yy < SH; yy++) for (let xx = x0; xx < x1 && xx < SW; xx++) { const i = (yy * SW + xx) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; a += px[i + 3]; n++; }
      const o = (y * W + x) * 4; if (n) { out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n; } } }
  return out;
}
function boxBlur(f: Float32Array, W: number, H: number, r: number): Float32Array {
  if (r < 1) return f; const t = new Float32Array(W * H), o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x <= r; x++) s += f[y * W + Math.min(W - 1, Math.max(0, x))]; for (let x = 0; x < W; x++) { t[y * W + x] = s / (2 * r + 1); s += f[y * W + Math.min(W - 1, x + r + 1)] - f[y * W + Math.max(0, x - r)]; } }
  for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[Math.min(H - 1, Math.max(0, y)) * W + x]; for (let y = 0; y < H; y++) { o[y * W + x] = s / (2 * r + 1); s += t[Math.min(H - 1, y + r + 1) * W + x] - t[Math.max(0, y - r) * W + x]; } }
  return o;
}
/** সামনের বস্তু = true। স্বচ্ছতা থাকলে alpha, নইলে বর্ডারের রং থেকে ফ্লাড-ফিল। */
export function foregroundMask(px: Uint8Array, W: number, H: number): Uint8Array {
  const N = W * H, fg = new Uint8Array(N); let lowA = 0; for (let i = 0; i < N; i++) if (px[i * 4 + 3] < 200) lowA++;
  if (lowA > N * 0.01) { for (let i = 0; i < N; i++) fg[i] = px[i * 4 + 3] > 128 ? 1 : 0; }
  else {
    const bm = [0, 0, 0], bs = [0, 0, 0]; let n = 0; const ring = (x: number, y: number) => { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) { bm[c] += px[i + c]; bs[c] += px[i + c] * px[i + c]; } n++; };
    for (let x = 0; x < W; x++) for (let k = 0; k < 2; k++) { ring(x, k); ring(x, H - 1 - k); } for (let y = 2; y < H - 2; y++) for (let k = 0; k < 2; k++) { ring(k, y); ring(W - 1 - k, y); }
    let sd = 0; for (let c = 0; c < 3; c++) { bm[c] /= n; sd += Math.sqrt(Math.max(0, bs[c] / n - bm[c] * bm[c])); } sd /= 3; const thr = Math.max(30, 2.5 * sd + 20);
    const similar = (i: number) => Math.hypot(px[i * 4] - bm[0], px[i * 4 + 1] - bm[1], px[i * 4 + 2] - bm[2]) < thr;
    const bg = new Uint8Array(N), st: number[] = []; const push = (i: number) => { if (!bg[i] && similar(i)) { bg[i] = 1; st.push(i); } };
    for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); } for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
    while (st.length) { const i = st.pop()!, x = i % W, y = (i / W) | 0; if (x > 0) push(i - 1); if (x < W - 1) push(i + 1); if (y > 0) push(i - W); if (y < H - 1) push(i + W); }
    for (let i = 0; i < N; i++) fg[i] = bg[i] ? 0 : 1;
  }
  // সবচেয়ে বড় সংযুক্ত অংশ রাখা
  const lab = new Int32Array(N); let best = 0, bestN = 0, cur = 0; const stack: number[] = [];
  for (let s = 0; s < N; s++) { if (!fg[s] || lab[s]) continue; cur++; let cnt = 0; stack.push(s); lab[s] = cur;
    while (stack.length) { const i = stack.pop()!, x = i % W, y = (i / W) | 0; cnt++; const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]; for (const j of nb) if (j >= 0 && fg[j] && !lab[j]) { lab[j] = cur; stack.push(j); } }
    if (cnt > bestN) { bestN = cnt; best = cur; } }
  const out = new Uint8Array(N); for (let i = 0; i < N; i++) out[i] = lab[i] === best && best ? 1 : 0;
  const frac = bestN / N; if (frac < 0.03) throw new Error("ছবিতে স্পষ্ট বস্তু পাওয়া যায়নি (পটভূমি আর বস্তুর রং প্রায় এক)। সাদা/একরঙা পটভূমির ছবি দিন।");
  if (frac > 0.97) throw new Error("পটভূমি আলাদা করা যায়নি — ছবিতে বস্তু পুরো ফ্রেম জুড়ে। বস্তুর চারপাশে একরঙা পটভূমি রেখে ছবি দিন।");
  return out;
}

export function buildRelief(src: Uint8Array, SW: number, SH: number, opts: ReliefOpts = {}): Char3D {
  const maxSide = opts.maxSide ?? 640, sc = Math.min(1, maxSide / Math.max(SW, SH)), W = Math.max(8, Math.round(SW * sc)), H = Math.max(8, Math.round(SH * sc));
  const px = downscale(src, SW, SH, W, H), fg = foregroundMask(px, W, H), N = W * H;
  let x0 = W, x1 = -1, y0 = H, y1 = -1, area = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (fg[y * W + x]) { area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, cx = (x0 + x1) / 2, ground = y1 + 1;
  // ---- উজ্জ্বলতা ও খোদাই-ডিটেইল
  const L = new Float32Array(N); for (let i = 0; i < N; i++) L[i] = (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) / 255;
  const sm = boxBlur(boxBlur(L, W, H, 1), W, H, 1), lg = boxBlur(boxBlur(boxBlur(L, W, H, Math.max(3, Math.round(bw / 18))), W, H, Math.max(3, Math.round(bw / 18))), W, H, Math.max(3, Math.round(bw / 18)));
  const D = new Float32Array(N), abs: number[] = []; for (let i = 0; i < N; i++) if (fg[i]) { D[i] = sm[i] - lg[i]; abs.push(Math.abs(D[i])); }
  abs.sort((a, b) => a - b); const p95 = Math.max(0.02, abs[Math.floor(abs.length * 0.95)] || 0.02); for (let i = 0; i < N; i++) D[i] = fg[i] ? Math.max(-1, Math.min(1, D[i] / p95)) : 0;
  // ---- উচ্চতা-ক্ষেত্র
  const dist = distanceInside(fg, W, H), R = Math.max(4, 0.2 * bw), dep = opts.depth ?? 1, amp = 0.032 * bw * (opts.detail ?? 1), edge = 0.3 * R;
  const hb = new Float32Array(N), hz = new Float32Array(N);
  for (let i = 0; i < N; i++) { const d = fg[i] ? dist[i] : 0, pr = d >= R ? R : Math.sqrt(Math.max(0, d * (2 * R - d))); hb[i] = (edge + 0.7 * pr) * dep; const k = Math.min(1, Math.max(0, d / (0.04 * bw))); hz[i] = hb[i] + amp * D[i] * (k * k * (3 - 2 * k)); }
  const hzS = boxBlur(hz, W, H, opts.smooth ?? 2), hbS = boxBlur(hb, W, H, 2);
  // ---- গ্রিড মেশ
  const half = !!opts.half, st = Math.max(1, Math.round(Math.sqrt((area * (half ? 2.6 : 4)) / (opts.maxTris ?? 24000)))), GW = Math.ceil(W / st), GH = Math.ceil(H / st), VW = GW + 1;
  const inM = (x: number, y: number) => { x = Math.min(W - 1, Math.max(0, Math.round(x))); y = Math.min(H - 1, Math.max(0, Math.round(y))); return fg[y * W + x]; };
  const cell = new Uint8Array(GW * GH); for (let cy = 0; cy < GH; cy++) for (let cx2 = 0; cx2 < GW; cx2++) { const xa = cx2 * st, ya = cy * st, xb = xa + st - 1, yb = ya + st - 1; const n = inM(xa, ya) + inM(xb, ya) + inM(xa, yb) + inM(xb, yb) + inM((xa + xb) / 2, (ya + yb) / 2); cell[cy * GW + cx2] = n >= 3 ? 1 : 0; }
  const s = (opts.heightM ?? 1.6) / Math.max(bh, bw), P: number[] = [], U: number[] = [], Cc: number[] = [], NR: number[] = [], idx: number[] = [], fid = new Int32Array(VW * (GH + 1)).fill(-1), bid = new Int32Array(VW * (GH + 1)).fill(-1);
  const TH = half ? H : 2 * H, vb = (yp: number) => (half ? yp : H + yp), px2 = (gx: number) => Math.min(W - 1, gx * st), py2 = (gy: number) => Math.min(H - 1, gy * st);
  const addV = (xp: number, yp: number, z: number, v: number, nrm: [number, number, number]) => { const i = Math.min(N - 1, Math.round(yp) * W + Math.round(xp)); P.push((xp - cx) * s, (ground - yp) * s, z * s); U.push(xp / W, v / TH); const k = Math.min(N - 1, Math.max(0, i)) * 4; Cc.push(px[k], px[k + 1], px[k + 2]); NR.push(nrm[0], nrm[1], nrm[2]); return P.length / 3 - 1; };
  const front = (gx: number, gy: number) => { const k = gy * VW + gx; if (fid[k] < 0) { const xp = px2(gx), yp = py2(gy); fid[k] = addV(xp, yp, hzS[Math.round(yp) * W + Math.round(xp)], yp, [0, 0, 0]); } return fid[k]; };
  const bz = (xp: number, yp: number) => (half ? -edge * dep : -(edge * dep + 0.6 * (hbS[Math.round(yp) * W + Math.round(xp)] - edge * dep)));
  const back = (gx: number, gy: number) => { const k = gy * VW + gx; if (bid[k] < 0) { const xp = px2(gx), yp = py2(gy); bid[k] = addV(xp, yp, bz(xp, yp), vb(yp), [0, 0, 0]); } return bid[k]; };
  const CB = 4, blockFull = (bx: number, by: number) => { for (let y = by; y < by + CB; y++) for (let x = bx; x < bx + CB; x++) if (!cell[y * GW + x]) return false; return true; };
  const coarse = new Uint8Array(GW * GH); if (half) for (let by = 0; by + CB <= GH; by += CB) for (let bx = 0; bx + CB <= GW; bx += CB) if (blockFull(bx, by)) for (let y = by; y < by + CB; y++) for (let x = bx; x < bx + CB; x++) coarse[y * GW + x] = 1;
  for (let cy = 0; cy < GH; cy++) for (let cx2 = 0; cx2 < GW; cx2++) { if (!cell[cy * GW + cx2]) continue;
    const a = front(cx2, cy), b = front(cx2 + 1, cy), c = front(cx2, cy + 1), d = front(cx2 + 1, cy + 1); idx.push(a, c, d, a, d, b);
    if (!half || !coarse[cy * GW + cx2]) { const a2 = back(cx2, cy), b2 = back(cx2 + 1, cy), c2 = back(cx2, cy + 1), d2 = back(cx2 + 1, cy + 1); idx.push(a2, d2, c2, a2, b2, d2); } }
  if (half) for (let by = 0; by + CB <= GH; by += CB) for (let bx = 0; bx + CB <= GW; bx += CB) { if (!blockFull(bx, by)) continue; // সমতল পেছন: ৪×৪ ঘর = ১টি চতুর্ভুজ
    const a2 = back(bx, by), b2 = back(bx + CB, by), c2 = back(bx, by + CB), d2 = back(bx + CB, by + CB); idx.push(a2, d2, c2, a2, b2, d2); }
  // সামনের/পেছনের নর্মাল (ক্ষেত্রফল-ভারিত)
  const nrmAcc = new Float32Array(P.length); const tri = (a: number, b: number, c: number, acc: boolean) => { const ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2], bx = P[c * 3] - P[a * 3], by = P[c * 3 + 1] - P[a * 3 + 1], bz2 = P[c * 3 + 2] - P[a * 3 + 2]; const nx = ay * bz2 - az * by, ny = az * bx - ax * bz2, nz = ax * by - ay * bx; if (acc) for (const v of [a, b, c]) { nrmAcc[v * 3] += nx; nrmAcc[v * 3 + 1] += ny; nrmAcc[v * 3 + 2] += nz; } return [nx, ny, nz]; };
  for (let t = 0; t < idx.length; t += 3) tri(idx[t], idx[t + 1], idx[t + 2], true);
  for (let v = 0; v < P.length / 3; v++) { const x = nrmAcc[v * 3], y = nrmAcc[v * 3 + 1], z = nrmAcc[v * 3 + 2], l = Math.hypot(x, y, z) || 1; NR[v * 3] = x / l; NR[v * 3 + 1] = y / l; NR[v * 3 + 2] = z / l; }
  // দেয়াল (নিজস্ব ভার্টেক্স, বাইরের দিকে নর্মাল)
  const wall = (g1x: number, g1y: number, g2x: number, g2y: number, o: [number, number]) => {
    const xa = px2(g1x), ya = py2(g1y), xb = px2(g2x), yb = py2(g2y), fa = hzS[Math.round(ya) * W + Math.round(xa)], fb = hzS[Math.round(yb) * W + Math.round(xb)];
    const n: [number, number, number] = [o[0], o[1], 0], v0 = addV(xa, ya, fa, vb(ya), n), v1 = addV(xb, yb, fb, vb(yb), n), v2 = addV(xa, ya, bz(xa, ya), vb(ya), n), v3 = addV(xb, yb, bz(xb, yb), vb(yb), n);
    for (const t of [[v0, v1, v2], [v1, v3, v2]]) { const c = tri(t[0], t[1], t[2], false); if (c[0] * o[0] + c[1] * o[1] < 0) idx.push(t[0], t[2], t[1]); else idx.push(t[0], t[1], t[2]); } };
  const isC = (x: number, y: number) => x >= 0 && y >= 0 && x < GW && y < GH && cell[y * GW + x] === 1;
  for (let cy = 0; cy < GH; cy++) for (let cx2 = 0; cx2 < GW; cx2++) { if (!cell[cy * GW + cx2]) continue;
    if (!isC(cx2, cy - 1)) wall(cx2, cy, cx2 + 1, cy, [0, 1]); if (!isC(cx2, cy + 1)) wall(cx2, cy + 1, cx2 + 1, cy + 1, [0, -1]);
    if (!isC(cx2 - 1, cy)) wall(cx2, cy, cx2, cy + 1, [-1, 0]); if (!isC(cx2 + 1, cy)) wall(cx2 + 1, cy, cx2 + 1, cy + 1, [1, 0]); }
  // ---- টেক্সচার: রঙিন (আসল ছবি + ঝাপসা পেছন) ও মাটির-রঙের বেক-শেডিং
  const op = new Uint8Array(px); for (let i = 0; i < N; i++) if (!fg[i]) op[i * 4 + 3] = 0; const fr = bleed(op, W, H, 6); for (let i = 0; i < N; i++) fr[i * 4 + 3] = 255;
  const bk = maskedBlur(fr, fg, W, H, Math.max(3, Math.round(bh / 55))), tex = new Uint8Array(W * TH * 4); tex.set(fr, 0); if (!half) tex.set(bk, N * 4);
  const clay = new Uint8Array(W * TH * 4), base = [214, 120, 78], Ln = Math.hypot(-0.45, 0.55, 0.7), lx = -0.45 / Ln, ly = 0.55 / Ln, lz = 0.7 / Ln;
  const hh = (x: number, y: number) => hz[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, dzx = (hh(x + 1, y) - hh(x - 1, y)) / 2, dzy = (hh(x, y + 1) - hh(x, y - 1)) / 2; let nx = -dzx, ny = dzy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const sh = Math.max(0, nx * lx + ny * ly + nz * lz), k = (0.3 + 0.85 * sh) * (0.88 + 0.12 * (D[i] * 0.5 + 0.5)); for (let c = 0; c < 3; c++) { clay[i * 4 + c] = Math.min(255, base[c] * k); if (!half) clay[(N + i) * 4 + c] = base[c] * 0.62; } clay[i * 4 + 3] = 255; clay[(N + i) * 4 + 3] = 255; }
  const nV = P.length / 3, wgt = new Float32Array(nV * 4); for (let v = 0; v < nV; v++) wgt[v * 4] = 1;
  return { pos: new Float32Array(P), nrm: new Float32Array(NR), uv: new Float32Array(U), col: new Uint8Array(Cc), idx: new Uint32Array(idx), jnt: new Uint16Array(nV * 4), wgt, piece: new Uint8Array(nV),
    pieceRanges: [{ name: "object", first: 0, count: idx.length }], joints: [{ name: "root", parent: -1, pos: [0, 0, 0] }], scale: s, srcW: W, srcH: H, heightM: bh * s,
    tex: { w: W, h: TH, rgba: tex }, texClay: { w: W, h: TH, rgba: clay }, static: true, stats: { verts: nV, tris: idx.length / 3, step: st } };
}
