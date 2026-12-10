// স্বয়ংক্রিয়-রিগ চরিত্র: একটি PNG থেকে অ্যাপ নিজে মাথা/হাত/পা কেটে হাড়-রিগে নড়ায় (সম্পূর্ণ অফলাইন, কোনো মডেল/নেটওয়ার্ক নয়)।
import type { Action, Pose, Shape } from "./shapes";

export type RigPart = { id: string; u: number; v: number; pw: number; ph: number; x: number; y: number; w: number; h: number; pv: [number, number]; par: string | null };
// sw,sh = মূল ছবির মাপ; ground = পায়ের তলার সারি; cx = শরীরের মাঝ; mouth = [x, y, প্রস্থ] (মূল ছবির পিক্সেলে); legTop/legLen = বসার ভঙ্গির জন্য
export type Rig = { v: 1; sw: number; sh: number; parts: RigPart[]; ground: number; cx: number; mouth: [number, number, number]; legTop: number; skirt: boolean; hasArms: boolean };
export const RIG_ACTIONS: Exclude<Action, "auto" | "fly">[] = ["stand", "talk", "walk", "run", "jump", "sit", "dance", "wave", "laugh", "cry", "angry", "clap", "point", "namaste", "thumbsup", "think", "bow", "cheer", "shrug", "sleep"] as any;

const sin = Math.sin, cos = Math.cos, abs = Math.abs, max = Math.max, D = Math.PI / 180;
type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const T = (x: number, y: number): M => [1, 0, 0, 1, x, y];
const Ro = (deg: number, px: number, py: number): M => { const c = cos(deg * D), s = sin(deg * D); return [c, s, -s, c, px - c * px + s * py, py - s * px - c * py]; };

type Pl = { x?: number; y?: number; rot?: number; U?: [number, number]; F?: [number, number]; leg?: [number, number]; lift?: [number, number]; head?: number; sq?: number; mouth?: boolean; shake?: number };
// L = ছবির বাঁ দিকের (দর্শকের বাঁ), R = ডান। ধনাত্মক কোণ: L হাত/পা বাইরে-সরে, R-এ ঋণাত্মক। একক = ৩৩০-পিক্সেল-উঁচু চরিত্রের পিক্সেল।
export function rigPlan(act: string, t: number): Pl {
  const s = sin(t), c = cos(t), a = abs(s);
  switch (act) {
    case "walk": { const g = 9 * s; return { y: -4 * abs(c), leg: [g, -g], lift: [5 * max(0, s), 5 * max(0, -s)], U: [-g * 0.8, g * 0.8], F: [-6 - 4 * s, -6 + 4 * s], head: 1.2 * s }; }
    case "run": { const g = 18 * s; return { y: -11 * abs(c), rot: 4, leg: [g, -g], lift: [12 * max(0, s), 12 * max(0, -s)], U: [-g * 1.3, g * 1.3], F: [-70, -70], head: -2 }; }
    case "jump": { const p = (s + 1) / 2; return { y: 28 - 112 * p, U: [30 + 105 * p, -30 - 105 * p], F: [0, 0], leg: [6 * p, -6 * p] }; }
    case "wave": return { U: [4, -150], F: [0, -14 + 26 * s], head: 2 * s * 0.5 };
    case "clap": { const o = s > 0 ? 1 : 0; return { y: o ? -2 : 0, U: [-12, 12], F: [o ? -100 : -52, o ? 100 : 52] }; }
    case "dance": return { y: -7 * a, rot: 4 * s, x: 9 * s, U: [100 + 40 * s, -100 + 40 * s], F: [-20 * s, -20 * s], leg: [8 * s, 8 * s], lift: [6 * max(0, s), 6 * max(0, -s)], head: -3 * s };
    case "sit": return { sq: 0.5, U: [-10, 10], F: [-30, 30] };
    case "sleep": return { rot: -90, y: -62, U: [4, -4] };
    case "angry": return { x: 2.5 * (s > 0 ? 1 : -1), U: [12, -12], F: [16, -16], head: 2 * (s > 0 ? 1 : -1) };
    case "cry": return { y: 2 * (s > 0 ? 1 : -1), head: 7 + 1.5 * s, U: [-18, 18], F: [-158, 158], shake: 1.5 * s };
    case "laugh": return { y: s > 0 ? -9 : 0, rot: 3 * (s > 0 ? 1 : -1), U: [-6, 6], F: [-78, 78], head: -5 };
    case "point": return { U: [4, -80], F: [0, 0] };
    case "namaste": return { U: [-20, 20], F: [-120, 120], head: 4 };
    case "thumbsup": return { U: [4, -40], F: [0, -85] };
    case "think": return { U: [4, -30], F: [0, -135], head: 6 };
    case "bow": return { rot: 14 + 4 * s, U: [3, -3] };
    case "cheer": return { y: -8 * abs(sin(t * 2)), U: [150, -150], F: [0, 0] };
    case "shrug": return { U: [-10, 10], F: [-70, 70], head: 3 * s };
    case "talk": return { y: -2 * a, U: [6, -22 - 8 * s], F: [0, -45 - 15 * s], mouth: true, head: 1.5 * s };
    default: return { y: -1.2 * sin(t * 0.5), U: [2.5 * sin(t * 0.5), -2.5 * sin(t * 0.5)] };
  }
}

export function rigShapes(key: string, rig: Rig, p: Pose, H = 330): Shape[] {
  return rigDraw(key, rig, p, rigPlan(p.action, p.phase), H);
}
/** হাতে-দেওয়া ভঙ্গি (পরীক্ষার স্লাইডার): কোণ ডিগ্রিতে। L = ছবির বাঁ। */
export type ManualPose = { armUL: number; armFL: number; armUR: number; armFR: number; legL: number; legR: number; head: number };
export const ZERO_POSE: ManualPose = { armUL: 0, armFL: 0, armUR: 0, armFR: 0, legL: 0, legR: 0, head: 0 };
export const manualPl = (m: ManualPose): Pl => ({ U: [m.armUL, m.armUR], F: [m.armFL, m.armFR], leg: [m.legL, m.legR], head: m.head });
export function rigDraw(key: string, rig: Rig, p: Pose, pl: Pl, H = 330): Shape[] {
  const U = rig.sh / 330, byId: Record<string, RigPart> = {}; for (const q of rig.parts) byId[q.id] = q;
  const k = H / rig.sh, BASE = mul([k, 0, 0, k, 0, 0], T(-rig.sw / 2, -rig.sh));
  let W: M = T(((pl.x ?? 0) + (pl.shake ?? 0)) * U, (pl.y ?? 0) * U);
  if (pl.rot === -90) { W = mul(W, T(0, 0.5 * (rig.sh - rig.sw) * 0.95)); W = mul(W, Ro(-90, rig.cx, rig.ground - rig.sh / 2)); }   // শোয়া: মাঝের চারপাশে ঘুরে মাটিতে
  else if (pl.rot) W = mul(W, Ro(pl.rot, rig.cx, rig.ground));
  const sq = pl.sq ?? 1, dSq = (1 - sq) * (rig.ground - rig.legTop);
  if (dSq) W = mul(W, T(0, dSq));
  const ang = (id: string): number => {
    const i = id.endsWith("L") ? 0 : 1;
    if (id.startsWith("armU")) return pl.U ? pl.U[i] : 0;
    if (id.startsWith("armF")) return pl.F ? pl.F[i] : 0;
    if (id.startsWith("leg")) return pl.leg ? pl.leg[i] * (rig.skirt ? 0.2 : 1) : 0;
    if (id === "head") return pl.head ?? 0;
    return 0;
  };
  const chain = (id: string): string[] => { const o: string[] = []; for (let c: string | null = id; c && byId[c]; c = byId[c].par) o.unshift(c); return o; };
  const order = ["legL", "legR", "base", "armUL", "armFL", "armUR", "armFR", "head"].filter((i) => byId[i]);
  const out: Shape[] = []; let headM: M = W;
  for (const id of order) {
    const q = byId[id]; let m: M = W;
    if (id.startsWith("leg")) { const li = id.endsWith("L") ? 0 : 1, lf = pl.lift ? pl.lift[li] * (rig.skirt ? 0.4 : 1) : 0; if (lf) m = mul(m, T(0, -lf * U)); }
    for (const c of chain(id)) { const a = ang(c), pv = byId[c].pv; if (a) m = mul(m, Ro(a, pv[0], pv[1])); }
    if (id === "head") headM = m;
    m = mul(BASE, m);
    const sc = Math.hypot(m[0], m[1]), rot = Math.atan2(m[1], m[0]) / D;
    let y = q.y, h = q.h; if (id.startsWith("leg") && sq !== 1) { h = q.h * sq; }
    out.push({ t: "img", k: key, u: q.u, v: q.v, pw: q.pw, ph: q.ph, x: q.x, y, w: q.w, h, e: m[4], f: m[5], r: rot, s: sc });
  }
  // মুখ-ওভারলে (লিপ-সিঙ্ক): ছবির আঁকা মুখের ওপর খোলা মুখ বসে; বন্ধ হলে কিছু নয়
  const mo = p.mouth, talking = !!mo || pl.mouth || p.talk > 0.12;
  if (talking) {
    const open = mo ? (mo.open < 0.12 ? 0 : mo.open) : sin(p.phase * 3) > 0 ? 0.8 : 0, shape = mo?.shape ?? "A";
    if (open > 0 && shape !== "M") {
      const [mx, my, mw] = rig.mouth, m2 = mul(BASE, headM), cxm = m2[0] * mx + m2[2] * my + m2[4], cym = m2[1] * mx + m2[3] * my + m2[5], sc = Math.hypot(m2[0], m2[1]);
      const rx = (shape === "O" || shape === "U" ? 0.32 : shape === "E" ? 0.62 : 0.5) * mw * sc, ry = (shape === "E" ? 0.14 : 0.3) * mw * sc * (0.4 + 0.6 * open);
      out.push({ t: "ellipse", x: cxm, y: cym, rx, ry: max(1, ry), fill: "#5b1d1d" });
      if (ry > 3 && shape !== "E") out.push({ t: "ellipse", x: cxm, y: cym + ry * 0.45, rx: rx * 0.6, ry: ry * 0.4, fill: "#c4544f" });
    }
  }
  return out;
}
