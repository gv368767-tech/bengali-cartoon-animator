// 3D: কঙ্কাল-ভঙ্গি, হাঁটার চক্র, লিনিয়ার-ব্লেন্ড স্কিনিং, ক্যামেরা-প্রজেকশন ও আঁকার-তালিকা (Skia/পরীক্ষার রাস্টার উভয়ের জন্য)।
import { Char3D, J, JOINT_NAMES } from "./mesh3d";

export type Q = [number, number, number, number];           // x,y,z,w
export type Pose = { q: Q[]; rootT: [number, number, number] };
const D = Math.PI / 180;
export const qAxis = (ax: "x" | "y" | "z", deg: number): Q => { const h = (deg * D) / 2, s = Math.sin(h), c = Math.cos(h); return ax === "x" ? [s, 0, 0, c] : ax === "y" ? [0, s, 0, c] : [0, 0, s, c]; };
export const qMul = (a: Q, b: Q): Q => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const restPose = (): Pose => ({ q: JOINT_NAMES.map(() => [0, 0, 0, 1] as Q), rootT: [0, 0, 0] });

// ---- 4×4 ম্যাট্রিক্স (কলাম-মেজর, glTF-এর মতো)
type M = Float64Array;
const ident = (): M => { const m = new Float64Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
const mul = (a: M, b: M): M => { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const trans = (x: number, y: number, z: number): M => { const m = ident(); m[12] = x; m[13] = y; m[14] = z; return m; };
const fromQ = (q: Q): M => { const [x, y, z, w] = q, m = ident(); m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + z * w); m[2] = 2 * (x * z - y * w); m[4] = 2 * (x * y - z * w); m[5] = 1 - 2 * (x * x + z * z); m[6] = 2 * (y * z + x * w); m[8] = 2 * (x * z + y * w); m[9] = 2 * (y * z - x * w); m[10] = 1 - 2 * (x * x + y * y); return m; };

/** হাঁটা: সামনে = +Z। হাঁটুর বাঁক শুধু সামনে-দোলার সময়, হাত পায়ের উল্টো দিকে, কোমর/কাঁধের হালকা মোচড় ও ওঠানামা */
export const WALK_PERIOD = 1.0;
export function walkPose(t: number, heightM = 1.2): Pose {
  const ph = (2 * Math.PI * t) / WALK_PERIOD, s = Math.sin(ph), p = restPose(), set = (j: keyof typeof J, q: Q) => { p.q[J[j]] = q; };
  const A_LEG = 28, A_ARM = 24, KNEE = 38;
  set("hipL", qAxis("x", -A_LEG * s)); set("hipR", qAxis("x", A_LEG * s));
  set("kneeL", qAxis("x", KNEE * Math.max(0, Math.cos(ph)))); set("kneeR", qAxis("x", KNEE * Math.max(0, -Math.cos(ph))));
  set("shoulderL", qAxis("x", A_ARM * s)); set("shoulderR", qAxis("x", -A_ARM * s));
  set("elbowL", qAxis("x", -(12 + 16 * Math.max(0, -s)))); set("elbowR", qAxis("x", -(12 + 16 * Math.max(0, s))));
  set("hips", qAxis("y", 5 * s)); set("spine", qAxis("y", -8 * s)); set("neck", qAxis("y", 3 * s));
  p.rootT = [0, 0.012 * heightM * Math.cos(2 * ph), 0];
  return p;
}
export const RUN_PERIOD = 0.5; // t∈[0,1) এ ২ পূর্ণ ধাপ-চক্র, তাই লুপ মসৃণ
/** দৌড়: বড় পা-হাতের দোল, ভাঁজ-করা কনুই, সামনে ঝোঁকা, প্রতি চক্রে শূন্যে ওঠা */
export function runPose(t: number, heightM = 1.2): Pose {
  const ph = (2 * Math.PI * t) / RUN_PERIOD, s = Math.sin(ph), p = restPose(), set = (j: keyof typeof J, q: Q) => { p.q[J[j]] = q; };
  set("hipL", qAxis("x", -45 * s)); set("hipR", qAxis("x", 45 * s));
  set("kneeL", qAxis("x", 18 + 80 * Math.max(0, Math.cos(ph)))); set("kneeR", qAxis("x", 18 + 80 * Math.max(0, -Math.cos(ph))));
  set("shoulderL", qAxis("x", 48 * s)); set("shoulderR", qAxis("x", -48 * s));
  set("elbowL", qAxis("x", -(75 + 15 * s))); set("elbowR", qAxis("x", -(75 - 15 * s)));
  set("hips", qAxis("y", 7 * s)); set("spine", qAxis("x", 11)); set("neck", qAxis("y", -4 * s));
  p.rootT = [0, 0.03 * heightM * (0.5 + 0.5 * Math.cos(2 * ph)), 0];
  return p;
}
export const standPose = restPose;

/** কঙ্কালের বিশ্ব-ম্যাট্রিক্স ও স্কিন-ম্যাট্রিক্স (S = M · bind⁻¹) */
export function skinMatrices(c: Char3D, pose: Pose): { world: M[]; skin: M[] } {
  const n = c.joints.length, world: M[] = new Array(n), skin: M[] = new Array(n);
  for (let j = 0; j < n; j++) { const jt = c.joints[j], pp = jt.parent >= 0 ? c.joints[jt.parent].pos : [0, 0, 0];
    let local = mul(trans(jt.pos[0] - pp[0], jt.pos[1] - pp[1], jt.pos[2] - pp[2]), fromQ(pose.q[j]));
    if (jt.parent < 0) local = mul(trans(pose.rootT[0], pose.rootT[1], pose.rootT[2]), local);
    world[j] = jt.parent >= 0 ? mul(world[jt.parent], local) : local;
    skin[j] = mul(world[j], trans(-jt.pos[0], -jt.pos[1], -jt.pos[2])); }
  return { world, skin };
}
/** স্কিনিং: বিশ্রাম-মেশ → ভঙ্গির মেশ (অবস্থান ও নরমাল) */
export function skinMesh(c: Char3D, skin: M[], outP: Float32Array, outN: Float32Array) {
  const nV = c.pos.length / 3;
  for (let v = 0; v < nV; v++) {
    const px = c.pos[v * 3], py = c.pos[v * 3 + 1], pz = c.pos[v * 3 + 2], nx = c.nrm[v * 3], ny = c.nrm[v * 3 + 1], nz = c.nrm[v * 3 + 2]; let ox = 0, oy = 0, oz = 0, qx = 0, qy = 0, qz = 0;
    for (let k = 0; k < 4; k++) { const w = c.wgt[v * 4 + k]; if (!w) continue; const m = skin[c.jnt[v * 4 + k]];
      ox += w * (m[0] * px + m[4] * py + m[8] * pz + m[12]); oy += w * (m[1] * px + m[5] * py + m[9] * pz + m[13]); oz += w * (m[2] * px + m[6] * py + m[10] * pz + m[14]);
      qx += w * (m[0] * nx + m[4] * ny + m[8] * nz); qy += w * (m[1] * nx + m[5] * ny + m[9] * nz); qz += w * (m[2] * nx + m[6] * ny + m[10] * nz); }
    outP[v * 3] = ox; outP[v * 3 + 1] = oy; outP[v * 3 + 2] = oz; const l = Math.hypot(qx, qy, qz) || 1; outN[v * 3] = qx / l; outN[v * 3 + 1] = qy / l; outN[v * 3 + 2] = qz / l;
  }
}

/** আলো (মডেলের সঙ্গে স্থির): সামনে-ওপর থেকে মূল আলো, পেছন থেকে হালকা ফিল, চারপাশের আলো। gray = ধূসর মডেল */
export function litColors(c: Char3D, nrm: Float32Array, gray: boolean): Uint8Array {
  const nV = c.pos.length / 3, out = new Uint8Array(nV * 3), L1 = [0.3, 0.5, 0.81], L2 = [-0.35, 0.25, -0.9], n1 = Math.hypot(...L1), n2 = Math.hypot(...L2);
  for (let v = 0; v < nV; v++) { const x = nrm[v * 3], y = nrm[v * 3 + 1], z = nrm[v * 3 + 2];
    const d1 = Math.max(0, (x * L1[0] + y * L1[1] + z * L1[2]) / n1), d2 = Math.max(0, (x * L2[0] + y * L2[1] + z * L2[2]) / n2), k = Math.min(1.15, 0.5 + 0.5 * d1 + 0.3 * d2);
    for (let i = 0; i < 3; i++) out[v * 3 + i] = Math.max(0, Math.min(255, (gray ? 200 : c.col[v * 3 + i]) * k)); }
  return out;
}

// ---- ক্যামেরা: মডেল Y-অক্ষে yaw, X-অক্ষে pitch ঘুরে; সামান্য পারস্পেক্টিভ
export type Cam = { yaw: number; pitch: number; w: number; h: number; zoom?: number };
export function project(c: Char3D, P: Float32Array, cam: Cam, sx: Float32Array, sy: Float32Array, sz: Float32Array) {
  const yaw = cam.yaw * D, pit = cam.pitch * D, cy = Math.cos(yaw), sY = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
  const mid = c.heightM / 2, dist = c.heightM * 3.2, f = (Math.min(cam.w, cam.h * 0.62) / c.heightM) * 1.0 * (cam.zoom ?? 1) * 0.92 * (dist / (dist)), nV = P.length / 3;
  for (let v = 0; v < nV; v++) {
    const x = P[v * 3], y = P[v * 3 + 1] - mid, z = P[v * 3 + 2];
    const x1 = x * cy + z * sY, z1 = -x * sY + z * cy;                     // yaw (Y-অক্ষ)
    const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;                    // pitch (X-অক্ষ)
    const k = dist / (dist - z2);                                          // পারস্পেক্টিভ (ক্যামেরা +Z-এ)
    sx[v] = cam.w / 2 + x1 * f * k; sy[v] = cam.h / 2 - y2 * f * k; sz[v] = z2;
  }
}
/** দৃশ্যমান ত্রিভুজের তালিকা (পেছনমুখী বাদ), অংশ দূর→কাছে সাজানো। painter's algorithm */
export function drawList(c: Char3D, sx: Float32Array, sy: Float32Array, sz: Float32Array): { idx: Uint32Array; n: number } {
  const order = c.pieceRanges.map((r, i) => { let s = 0, n = 0; for (let t = r.first; t < r.first + r.count; t++) { s += sz[c.idx[t]]; n++; } return { i, z: n ? s / n : 0 }; }).sort((a, b) => a.z - b.z);
  const out = new Uint32Array(c.idx.length); let n = 0;
  for (const o of order) { const r = c.pieceRanges[o.i];
    for (let t = r.first; t < r.first + r.count; t += 3) { const a = c.idx[t], b = c.idx[t + 1], d = c.idx[t + 2];
      const area = (sx[b] - sx[a]) * (sy[d] - sy[a]) - (sy[b] - sy[a]) * (sx[d] - sx[a]);
      if (area < 0) { out[n++] = a; out[n++] = b; out[n++] = d; } } }
  if (c.static && n > 3) { // স্থির রিলিফ: ত্রিভুজ ধরে পেছন→সামনে সাজানো (ঢাকা-পড়া ঠিক রাখতে)
    const T = n / 3, ord = new Array<number>(T), zz = new Float32Array(T); for (let t = 0; t < T; t++) { ord[t] = t; zz[t] = sz[out[t * 3]] + sz[out[t * 3 + 1]] + sz[out[t * 3 + 2]]; }
    ord.sort((a, b) => zz[a] - zz[b]); const o2 = new Uint32Array(out.length); for (let k = 0; k < T; k++) { const t = ord[k]; o2[k * 3] = out[t * 3]; o2[k * 3 + 1] = out[t * 3 + 1]; o2[k * 3 + 2] = out[t * 3 + 2]; } return { idx: o2, n };
  }
  return { idx: out, n };
}

/** ত্রিভুজ-তালিকাকে খণ্ডে ভাগ (প্রতি খণ্ডে ≤ lim ভার্টেক্স), আঁকার ক্রম অক্ষুণ্ণ। Skia-র ১৬-বিট ইনডেক্সের সীমা এড়াতে। used = মূল ভার্টেক্স-নম্বর, idx = খণ্ডের স্থানীয় ইনডেক্স */
export function chunkMesh(idx: ArrayLike<number>, n: number, nV: number, lim = 60000): { used: number[]; idx: number[] }[] {
  const out: { used: number[]; idx: number[] }[] = [], loc = new Int32Array(nV).fill(-1); let used: number[] = [], ci: number[] = [];
  const flush = () => { if (!ci.length) return; out.push({ used, idx: ci }); for (const g of used) loc[g] = -1; used = []; ci = []; };
  for (let k = 0; k + 2 < n; k += 3) {
    if (used.length + 3 > lim) flush();
    for (let j = 0; j < 3; j++) { const g = idx[k + j]; if (loc[g] < 0) { loc[g] = used.length; used.push(g); } ci.push(loc[g]); }
  }
  flush(); return out;
}
