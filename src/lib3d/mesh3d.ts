// PNG → সত্যিকারের 3D মেশ (কোনো AI/ML/নেটওয়ার্ক নয়, খাঁটি জ্যামিতি)।
// পদ্ধতি: স্বয়ংক্রিয়-রিগের অংশ-লেবেল (মাথা/ধড়/হাত/পা) → প্রতিটি অংশের সিলুয়েটে "ফুলিয়ে-তোলা" (distance-transform থেকে বৃত্তাকার প্রোফাইল)
// সামনের ও পেছনের পৃষ্ঠ + কাটা-ধারে দেয়াল = বন্ধ ভরাট মেশ। হাড়-কঙ্কাল ও নরম ওজন (skin weights) সহ।
// অদেখা পেছনের রঙ = সামনের ছবির ঝাপসা রূপ (পোশাক), মাথার পেছনে চুলের রং — এটি অনুমান, সঠিক নয়।
import type { RigDiag } from "../lib/autoRig";

export type Joint = { name: string; parent: number; pos: [number, number, number] };
export const JOINT_NAMES = ["hips", "spine", "neck", "shoulderL", "elbowL", "shoulderR", "elbowR", "hipL", "kneeL", "hipR", "kneeR", "handL", "handR", "footL", "footR", "headTop"] as const;
export const J = Object.fromEntries(JOINT_NAMES.map((n, i) => [n, i])) as Record<(typeof JOINT_NAMES)[number], number>;
export const PIECES = ["torso", "head", "armL", "armR", "legL", "legR"] as const;
export type Char3D = {
  pos: Float32Array; nrm: Float32Array; uv: Float32Array; col: Uint8Array; idx: Uint32Array; jnt: Uint16Array; wgt: Float32Array; piece: Uint8Array;
  pieceRanges: { name: string; first: number; count: number }[];
  joints: Joint[]; scale: number; srcW: number; srcH: number; heightM: number;
  tex: { w: number; h: number; rgba: Uint8Array };
  stats: { verts: number; tris: number; step: number };
  /** রিলিফ (স্থির) মডেল: হাড়/অ্যানিমেশন নেই। texClay = মাটির-রঙের বেক-করা টেক্সচার */
  static?: boolean; texClay?: { w: number; h: number; rgba: Uint8Array };
};

const A_T = 48;
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a || 1e-9))); return t * t * (3 - 2 * t); };

export function distanceInside(fig: Uint8Array, W: number, H: number): Float32Array {
  const d = new Float32Array(W * H), BIG = 1e9, R2 = Math.SQRT2;
  for (let i = 0; i < W * H; i++) d[i] = fig[i] ? BIG : 0;
  const g = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : d[y * W + x]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!d[i]) continue; d[i] = Math.min(d[i], g(x - 1, y) + 1, g(x, y - 1) + 1, g(x - 1, y - 1) + R2, g(x + 1, y - 1) + R2); }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (!d[i]) continue; d[i] = Math.min(d[i], g(x + 1, y) + 1, g(x, y + 1) + 1, g(x + 1, y + 1) + R2, g(x - 1, y + 1) + R2); }
  return d;
}
/** সিলুয়েটের বাইরের স্বচ্ছ পিক্সেলে কাছের রং ছড়িয়ে দেওয়া (টেক্সচারের কিনারায় সাদা/কালো দাগ এড়াতে); সব পিক্সেল অস্বচ্ছ হয় */
export function bleed(px: Uint8Array, W: number, H: number, iters: number): Uint8Array {
  const out = new Uint8Array(px), ok = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) ok[i] = px[i * 4 + 3] >= A_T ? 1 : 0;
  let sr = 0, sg = 0, sb = 0, sn = 0; for (let i = 0; i < W * H; i++) if (ok[i]) { sr += px[i * 4]; sg += px[i * 4 + 1]; sb += px[i * 4 + 2]; sn++; }
  const avg = sn ? [sr / sn, sg / sn, sb / sn] : [128, 128, 128];
  for (let it = 0; it < iters; it++) {
    const nk = new Uint8Array(ok);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (ok[i]) continue; let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (ok[j]) { r += out[j * 4]; g += out[j * 4 + 1]; b += out[j * 4 + 2]; n++; } }
      if (n) { out[i * 4] = r / n; out[i * 4 + 1] = g / n; out[i * 4 + 2] = b / n; nk[i] = 1; } }
    ok.set(nk);
  }
  for (let i = 0; i < W * H; i++) { if (!ok[i]) { out[i * 4] = avg[0]; out[i * 4 + 1] = avg[1]; out[i * 4 + 2] = avg[2]; } else if (px[i * 4 + 3] < A_T) { /* ছড়ানো রং রাখা */ } out[i * 4 + 3] = 255; }
  return out;
}
/** শুধু চরিত্রের পিক্সেল ধরে ঝাপসা (integral image): কিনারায় পটভূমির রং মেশে না */
export function maskedBlur(rgba: Uint8Array, mask: Uint8Array, W: number, H: number, r: number): Uint8Array {
  const S = (W + 1) * (H + 1), I = [new Float64Array(S), new Float64Array(S), new Float64Array(S), new Float64Array(S)];
  for (let y = 0; y < H; y++) { let a = 0, b = 0, c = 0, m = 0; for (let x = 0; x < W; x++) { const i = y * W + x, k = mask[i]; a += rgba[i * 4] * k; b += rgba[i * 4 + 1] * k; c += rgba[i * 4 + 2] * k; m += k; const o = (y + 1) * (W + 1) + x + 1, u = y * (W + 1) + x + 1; I[0][o] = I[0][u] + a; I[1][o] = I[1][u] + b; I[2][o] = I[2][u] + c; I[3][o] = I[3][u] + m; } }
  const out = new Uint8Array(W * H * 4), q = (t: Float64Array, x0: number, y0: number, x1: number, y1: number) => t[(y1 + 1) * (W + 1) + x1 + 1] - t[y0 * (W + 1) + x1 + 1] - t[(y1 + 1) * (W + 1) + x0] + t[y0 * (W + 1) + x0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(W - 1, x + r), y0 = Math.max(0, y - r), y1 = Math.min(H - 1, y + r), m = q(I[3], x0, y0, x1, y1), i = (y * W + x) * 4;
    if (m > 0) { out[i] = q(I[0], x0, y0, x1, y1) / m; out[i + 1] = q(I[1], x0, y0, x1, y1) / m; out[i + 2] = q(I[2], x0, y0, x1, y1) / m; } else { out[i] = rgba[i]; out[i + 1] = rgba[i + 1]; out[i + 2] = rgba[i + 2]; } out[i + 3] = 255; }
  return out;
}
const med = (a: number[]) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };

export type BuildOpts = { heightM?: number; maxTris?: number };
export function buildChar3D(px: Uint8Array, W: number, H: number, diag: RigDiag, opts: BuildOpts = {}): Char3D {
  if (!diag.ok || !diag.rig || !diag.labels) throw new Error("3D মেশের জন্য সফল অটো-রিগ লাগে: " + (diag.errors[0] ?? "রিগ হয়নি"));
  const rig = diag.rig, L = diag.labels, byId = (id: string) => rig.parts.find((p) => p.id === id)!;
  const fig = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) fig[i] = px[i * 4 + 3] >= A_T ? 1 : 0;
  let top = H, bottom = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (fig[y * W + x]) { if (y < top) top = y; if (y > bottom) bottom = y; }
  const bh = bottom - top + 1, heightM = opts.heightM ?? 1.2, s = heightM / bh, cx = rig.cx, ground = rig.ground;
  const head = byId("head"), aUL = byId("armUL"), aFL = byId("armFL"), aUR = byId("armUR"), aFR = byId("armFR"), lL = byId("legL"), lR = byId("legR");
  const neckY = head.pv[1], ovN = Math.max(3, Math.round(bh * 0.03)), ovL = Math.max(4, Math.round(bh * 0.04));

  // ---- অংশ-মাস্ক (লেবেল থেকে) + জোড়ের ওভারল্যাপ
  const mask = PIECES.map(() => new Uint8Array(W * H));
  const pieceOfLabel = [0, 1, 2, 2, 3, 3, 4, 5];
  const hx0 = head.x - 2, hx1 = head.x + head.w + 2, legSplit = (lL.pv[0] + lR.pv[0]) / 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!fig[i]) continue; const l = L[i]; mask[pieceOfLabel[l]][i] = 1;
    if (l === 0 && y >= neckY && y < neckY + ovN && x >= hx0 && x <= hx1) mask[1][i] = 1;                         // মাথার নিচে ঘাড়ের ওভারল্যাপ
    if (l === 0 && y >= rig.legTop - ovL && y < rig.legTop) mask[x < legSplit ? 4 : 5][i] = 1; }                  // পায়ের ওপরে কোমরের ওভারল্যাপ
  const dist = distanceInside(fig, W, H);

  // ---- অংশভেদে "পুরুত্বের ব্যাসার্ধ" (R): মাথা গোলকের মতো, হাত-পা গোল নলের মতো, ধড় চ্যাপ্টা-ডিম্বাকার
  const medWidth = (m: Uint8Array) => { const ws: number[] = []; for (let y = 0; y < H; y++) { let c = 0; for (let x = 0; x < W; x++) c += m[y * W + x]; if (c) ws.push(c); } return ws.length ? med(ws) : 10; };
  const maxWidth = (m: Uint8Array) => { let mx = 0; for (let y = 0; y < H; y++) { let c = 0; for (let x = 0; x < W; x++) c += m[y * W + x]; if (c > mx) mx = c; } return mx; };
  const Rp = [0.30 * maxWidth(mask[0]), 0.46 * head.w, 0.5 * medWidth(mask[2]), 0.5 * medWidth(mask[3]), 0.5 * medWidth(mask[4]), 0.5 * medWidth(mask[5])];
  const prof = (d: number, R: number) => (d >= R ? R : Math.sqrt(Math.max(0, d * (2 * R - d))));

  // ---- কঙ্কাল (মডেল-স্থানাঙ্ক: X ডানে, Y ওপরে, Z দর্শকের দিকে; চরিত্র +Z-এ মুখ করে)
  const P = (x: number, y: number): [number, number, number] => [(x - cx) * s, (ground - y) * s, 0];
  const hipY = rig.legTop - ovL * 0.5, shY = aUL.pv[1], spineY = (hipY + shY) / 2;
  const legCx = (l: typeof lL) => l.x + l.w / 2, footY = ground - 1;
  const handEnd = (f: typeof aFL) => [f.x + f.w / 2, f.y + f.h] as [number, number];
  const kneeY = (hipY + footY) / 2;
  const jp: Record<string, [number, number]> = {
    hips: [cx, hipY], spine: [cx, spineY], neck: [head.pv[0], head.pv[1]], shoulderL: [aUL.pv[0], aUL.pv[1]], elbowL: [aFL.pv[0], aFL.pv[1]], shoulderR: [aUR.pv[0], aUR.pv[1]], elbowR: [aFR.pv[0], aFR.pv[1]],
    hipL: [lL.pv[0], hipY], kneeL: [legCx(lL), kneeY], hipR: [lR.pv[0], hipY], kneeR: [legCx(lR), kneeY], handL: handEnd(aFL), handR: handEnd(aFR), footL: [legCx(lL), footY], footR: [legCx(lR), footY], headTop: [head.x + head.w / 2, head.y],
  };
  const parent: Record<string, number> = { hips: -1, spine: J.hips, neck: J.spine, shoulderL: J.spine, elbowL: J.shoulderL, shoulderR: J.spine, elbowR: J.shoulderR, hipL: J.hips, kneeL: J.hipL, hipR: J.hips, kneeR: J.hipR, handL: J.elbowL, handR: J.elbowR, footL: J.kneeL, footR: J.kneeR, headTop: J.neck };
  const joints: Joint[] = JOINT_NAMES.map((n) => ({ name: n, parent: parent[n], pos: P(jp[n][0], jp[n][1]) }));

  // ---- টেক্সচার: ওপরের অর্ধেক = মূল ছবি (কিনারা ছড়ানো), নিচের অর্ধেক = পেছনের আনুমানিক রং
  const front = bleed(px, W, H, 8);
  const back = maskedBlur(front, fig, W, H, Math.max(4, Math.round(bh / 55)));
  const hairSamp: number[][] = [[], [], []]; { const ya = Math.round(top + (neckY - top) * 0.05), yb = Math.round(top + (neckY - top) * 0.22);
    for (let y = ya; y <= yb; y++) for (let x = Math.round(cx - head.w * 0.3); x <= Math.round(cx + head.w * 0.3); x++) { const i = y * W + x; if (x >= 0 && x < W && fig[i] && px[i * 4 + 3] > 200) { hairSamp[0].push(px[i * 4]); hairSamp[1].push(px[i * 4 + 1]); hairSamp[2].push(px[i * 4 + 2]); } } }
  const hair = hairSamp[0].length > 20 ? [med(hairSamp[0]), med(hairSamp[1]), med(hairSamp[2])] : null;
  const neckStart = top + (neckY - top) * 0.80;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!fig[i]) continue; const k = 0.9;
    if (hair && mask[1][i] && y < neckStart) { back[i * 4] = hair[0] * k; back[i * 4 + 1] = hair[1] * k; back[i * 4 + 2] = hair[2] * k; } else { back[i * 4] *= k; back[i * 4 + 1] *= k; back[i * 4 + 2] *= k; } }
  const TH = 2 * H, tex = new Uint8Array(W * TH * 4); tex.set(front, 0); tex.set(back, W * H * 4);
  const sample = (u: number, v: number): [number, number, number] => { const fx = Math.max(0, Math.min(W - 1.001, u * W - 0.5)), fy = Math.max(0, Math.min(TH - 1.001, v * TH - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0; const o = [0, 0, 0];
    for (let c = 0; c < 3; c++) { const a = tex[(y0 * W + x0) * 4 + c], b = tex[(y0 * W + x0 + 1) * 4 + c], cc = tex[((y0 + 1) * W + x0) * 4 + c], d = tex[((y0 + 1) * W + x0 + 1) * 4 + c]; o[c] = (a * (1 - ax) + b * ax) * (1 - ay) + (cc * (1 - ax) + d * ax) * ay; } return [o[0], o[1], o[2]]; };

  // ---- মেশ তৈরি
  let area = 0; for (let i = 0; i < W * H; i++) area += fig[i];
  const maxTris = opts.maxTris ?? 26000, step = Math.max(2, Math.ceil(Math.sqrt((area * 4) / maxTris)));
  const pos: number[] = [], uvs: number[] = [], pcs: number[] = [], vx: number[] = [], vy: number[] = [], idx: number[] = [], ranges: Char3D["pieceRanges"] = [];
  const addV = (x: number, y: number, z: number, back: boolean, piece: number) => { pos.push((x - cx) * s, (ground - y) * s, z * s); uvs.push(x / W, (back ? H + y : y) / TH); pcs.push(piece); vx.push(x); vy.push(y); return pos.length / 3 - 1; };
  for (let p = 0; p < PIECES.length; p++) {
    const m = mask[p]; let x0 = W, y0 = H, x1 = -1, y1 = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const first = idx.length; if (x1 < 0) { ranges.push({ name: PIECES[p], first, count: 0 }); continue; }
    const nx = Math.ceil((x1 - x0 + 1) / step) + 1, ny = Math.ceil((y1 - y0 + 1) / step) + 1, inM = (x: number, y: number) => { const xi = Math.round(x), yi = Math.round(y); return xi >= 0 && yi >= 0 && xi < W && yi < H ? m[yi * W + xi] : 0; };
    const cell = new Uint8Array((nx - 1) * (ny - 1)), fid = new Int32Array(nx * ny).fill(-1), bid = new Int32Array(nx * ny).fill(-1);
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const X = x0 + i * step, Y = y0 + j * step; const c = inM(X, Y) + inM(X + step, Y) + inM(X, Y + step) + inM(X + step, Y + step) + inM(X + step / 2, Y + step / 2); if (c >= 3) cell[j * (nx - 1) + i] = 1; }
    const node = (i: number, j: number) => { const k = j * nx + i; if (fid[k] < 0) { const X = x0 + i * step, Y = y0 + j * step, xi = Math.max(0, Math.min(W - 1, Math.round(X))), yi = Math.max(0, Math.min(H - 1, Math.round(Y))); const h = prof(dist[yi * W + xi], Rp[p]); fid[k] = addV(X, Y, h, false, p); bid[k] = addV(X, Y, -h, true, p); } return k; };
    const isC = (i: number, j: number) => i >= 0 && j >= 0 && i < nx - 1 && j < ny - 1 && cell[j * (nx - 1) + i] === 1;
    const wall = (ka: number, kb: number, ox: number, oy: number) => { // কাটা-ধারে দেয়াল: (ox,oy) = বাইরের দিক। নিজস্ব শীর্ষবিন্দু + ঝাপসা-টেক্সচার-অংশের UV, নইলে সামনে/পেছনের UV-র মাঝের পুরো ছবি জুড়ে ডোরা পড়ে
      const fa = fid[ka], fb = fid[kb]; if (pos[fa * 3 + 2] < 0.002 * heightM && pos[fb * 3 + 2] < 0.002 * heightM) return;
      const mk = (f: number, z: number) => addV(vx[f], vy[f], z, true, p), ha = pos[fa * 3 + 2] / s, hb = pos[fb * 3 + 2] / s;
      const A1 = mk(fa, ha), B1 = mk(fb, hb), B2 = mk(fb, -hb), A2 = mk(fa, -ha);
      const out = [ox, -oy, 0], tri = (a: number, b: number, c: number) => { const ax = pos[b * 3] - pos[a * 3], ay = pos[b * 3 + 1] - pos[a * 3 + 1], az = pos[b * 3 + 2] - pos[a * 3 + 2], bx = pos[c * 3] - pos[b * 3], by = pos[c * 3 + 1] - pos[b * 3 + 1], bz = pos[c * 3 + 2] - pos[b * 3 + 2]; const nxv = ay * bz - az * by, nyv = az * bx - ax * bz; if (nxv * out[0] + nyv * out[1] >= 0) idx.push(a, b, c); else idx.push(a, c, b); };
      tri(A1, B1, B2); tri(A1, B2, A2); };
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { if (!cell[j * (nx - 1) + i]) continue;
      const a = node(i, j), b = node(i + 1, j), c = node(i, j + 1), d = node(i + 1, j + 1);
      idx.push(fid[a], fid[c], fid[d], fid[a], fid[d], fid[b]);          // সামনের পৃষ্ঠ (+Z দিকে মুখ)
      idx.push(bid[a], bid[d], bid[c], bid[a], bid[b], bid[d]);          // পেছনের পৃষ্ঠ (−Z দিকে মুখ)
      if (!isC(i, j - 1)) wall(a, b, 0, -1); if (!isC(i, j + 1)) wall(c, d, 0, 1); if (!isC(i - 1, j)) wall(a, c, -1, 0); if (!isC(i + 1, j)) wall(b, d, 1, 0); }
    ranges.push({ name: PIECES[p], first, count: idx.length - first });
  }
  const nV = pos.length / 3, posA = new Float32Array(pos), nrm = new Float32Array(nV * 3);
  for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; const ux = posA[b * 3] - posA[a * 3], uy = posA[b * 3 + 1] - posA[a * 3 + 1], uz = posA[b * 3 + 2] - posA[a * 3 + 2], vxx = posA[c * 3] - posA[a * 3], vyy = posA[c * 3 + 1] - posA[a * 3 + 1], vzz = posA[c * 3 + 2] - posA[a * 3 + 2];
    const nxv = uy * vzz - uz * vyy, nyv = uz * vxx - ux * vzz, nzv = ux * vyy - uy * vxx; for (const k of [a, b, c]) { nrm[k * 3] += nxv; nrm[k * 3 + 1] += nyv; nrm[k * 3 + 2] += nzv; } }
  for (let v = 0; v < nV; v++) { const l = Math.hypot(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]) || 1; nrm[v * 3] /= l; nrm[v * 3 + 1] /= l; nrm[v * 3 + 2] /= l; }
  // ---- রঙ (টেক্সচার থেকে নমুনা) ও হাড়ের ওজন
  const col = new Uint8Array(nV * 3), jnt = new Uint16Array(nV * 4), wgt = new Float32Array(nV * 4);
  const kneeLY = jp.kneeL[1], band = Math.max(3, bh * 0.04), midY = (hipY + spineY) / 2;
  for (let v = 0; v < nV; v++) {
    const c = sample(uvs[v * 2], uvs[v * 2 + 1]); col[v * 3] = c[0]; col[v * 3 + 1] = c[1]; col[v * 3 + 2] = c[2];
    const y = vy[v], pc = pcs[v]; let a = 0, b = 0, wb = 0;
    if (pc === 1) { a = J.neck; b = J.neck; wb = 0; }
    else if (pc === 0) { a = J.hips; b = J.spine; wb = smooth(midY + bh * 0.08, midY - bh * 0.08, y); }
    else if (pc === 2) { a = J.shoulderL; b = J.elbowL; wb = smooth(jp.elbowL[1] - band, jp.elbowL[1] + band, y); }
    else if (pc === 3) { a = J.shoulderR; b = J.elbowR; wb = smooth(jp.elbowR[1] - band, jp.elbowR[1] + band, y); }
    else if (pc === 4) { a = J.hipL; b = J.kneeL; wb = smooth(kneeLY - band * 1.3, kneeLY + band * 1.3, y); }
    else { a = J.hipR; b = J.kneeR; wb = smooth(kneeLY - band * 1.3, kneeLY + band * 1.3, y); }
    jnt[v * 4] = a; jnt[v * 4 + 1] = b; wgt[v * 4] = 1 - wb; wgt[v * 4 + 1] = wb; if (a === b) { wgt[v * 4] = 1; wgt[v * 4 + 1] = 0; }
  }
  return { pos: posA, nrm, uv: new Float32Array(uvs), col, idx: new Uint32Array(idx), jnt, wgt, piece: new Uint8Array(pcs), pieceRanges: ranges, joints, scale: s, srcW: W, srcH: H, heightM, tex: { w: W, h: TH, rgba: tex }, stats: { verts: nV, tris: idx.length / 3, step } };
}
