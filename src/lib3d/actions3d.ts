// 3D চরিত্রের নতুন অ্যাকশন-লাইব্রেরি (আলাদা মডিউল; হাঁটা/দৌড় skin3d.ts-এই আছে)। প্রতিটি পোজ: u ∈ [0,1) চক্র-পর্যায় → কঙ্কালের ঘূর্ণন।
// সত্য: মুখে ঠোঁট/চোখ-পলক নেই (মডেলে মুখের জ্যামিতি নেই) — "কথা" মানে মাথা-হাতের ভঙ্গি, লিপ-সিঙ্ক নয়।
import { J } from "./mesh3d";
import { Pose, Q, qAxis, qMul, restPose } from "./skin3d";

const S = (u: number, k = 1) => Math.sin(2 * Math.PI * u * k);
const C = (u: number, k = 1) => Math.cos(2 * Math.PI * u * k);
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
type JN = keyof typeof J;
const mk = () => { const p = restPose(); const set = (j: JN, ...qs: Q[]) => { p.q[J[j]] = qs.reduce((a, q) => qMul(a, q)); }; return { p, set }; };

export function wavePose(u: number, h = 1.2): Pose { // ডান হাত তুলে নাড়া
  const { p, set } = mk();
  set("shoulderR", qAxis("z", -118), qAxis("x", 8)); set("elbowR", qAxis("z", -(30 + 26 * S(u, 2))));
  set("shoulderL", qAxis("x", 4)); set("elbowL", qAxis("x", -10));
  set("neck", qAxis("y", 6 * S(u))); set("spine", qAxis("z", 2 * S(u))); p.rootT = [0, 0.004 * h * C(u, 2), 0]; return p;
}
export function clapPose(u: number, h = 1.2): Pose { // দুই হাত সামনে এনে তালি
  const { p, set } = mk(), k = 0.5 + 0.5 * Math.max(0, S(u, 2)) ** 0.6; // ০=ফাঁক, ১=তালি
  set("shoulderL", qAxis("x", -62), qAxis("z", 18 * (1 - k) + 2)); set("shoulderR", qAxis("x", -62), qAxis("z", -(18 * (1 - k) + 2)));
  set("elbowL", qAxis("x", -50 - 18 * k)); set("elbowR", qAxis("x", -50 - 18 * k)); set("neck", qAxis("x", 4 * k));
  p.rootT = [0, 0.006 * h * k, 0]; return p;
}
export function talkPose(u: number, h = 1.2): Pose { // কথা বলার ভঙ্গি: মাথা নাড়া + হাতের ইশারা (লিপ-সিঙ্ক নয়)
  const { p, set } = mk();
  set("neck", qAxis("x", 5 * S(u, 3)), qAxis("y", 6 * S(u, 1))); set("spine", qAxis("y", -3 * S(u, 1)));
  set("shoulderR", qAxis("x", -38 + 12 * S(u, 2)), qAxis("z", -8)); set("elbowR", qAxis("x", -62 + 18 * S(u, 2)));
  set("shoulderL", qAxis("x", -16 + 6 * S(u, 2)), qAxis("z", 6)); set("elbowL", qAxis("x", -34 + 10 * S(u, 2)));
  p.rootT = [0, 0.003 * h * C(u, 3), 0]; return p;
}
export function jumpPose(u: number, h = 1.2): Pose { // বসা → লাফ → শূন্যে → নামা
  const { p, set } = mk(), c1 = sm(0, 0.25, u) * (1 - sm(0.25, 0.4, u)), c2 = sm(0.75, 0.88, u) * (1 - sm(0.88, 1, u)), cr = Math.max(c1, c2), air = sm(0.25, 0.42, u) * (1 - sm(0.62, 0.78, u)), y = Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.3) / 0.45))) ** 1;
  const arms = air;
  set("hipL", qAxis("x", -50 * cr - 22 * air)); set("hipR", qAxis("x", -50 * cr - 22 * air)); set("kneeL", qAxis("x", 88 * cr + 40 * air)); set("kneeR", qAxis("x", 88 * cr + 40 * air));
  set("spine", qAxis("x", 16 * cr)); set("shoulderL", qAxis("x", 30 * cr - 160 * arms), qAxis("z", 6 * arms)); set("shoulderR", qAxis("x", 30 * cr - 160 * arms), qAxis("z", -6 * arms));
  set("elbowL", qAxis("x", -10 * arms - 20 * cr)); set("elbowR", qAxis("x", -10 * arms - 20 * cr));
  p.rootT = [0, -0.2 * h * cr + 0.3 * h * y * (u > 0.3 && u < 0.75 ? 1 : 0), 0]; return p;
}
export function sitPose(u: number, h = 1.2): Pose { // চেয়ারে বসা (হালকা শ্বাসের দুলুনি)
  const { p, set } = mk();
  set("hipL", qAxis("x", -88)); set("hipR", qAxis("x", -88)); set("kneeL", qAxis("x", 90)); set("kneeR", qAxis("x", 90));
  set("shoulderL", qAxis("x", -20)); set("shoulderR", qAxis("x", -20)); set("elbowL", qAxis("x", -55)); set("elbowR", qAxis("x", -55));
  set("spine", qAxis("x", 2 * S(u))); set("neck", qAxis("y", 4 * S(u))); p.rootT = [0, -0.255 * h, 0]; return p;
}
export function sleepPose(u: number, h = 1.2): Pose { // চিত হয়ে শোয়া, ধীর শ্বাস
  const { p, set } = mk();
  set("hips", qAxis("x", -90)); set("shoulderL", qAxis("z", 12), qAxis("x", 6)); set("shoulderR", qAxis("z", -12), qAxis("x", 6)); set("elbowL", qAxis("x", -14)); set("elbowR", qAxis("x", -14));
  set("spine", qAxis("x", 1.6 * S(u))); set("neck", qAxis("x", 4)); p.rootT = [0, -0.43 * h + 0.004 * h * S(u), -0.02 * h]; return p;
}
export function dancePose(u: number, h = 1.2): Pose { // নাচ: কোমর দোলা, হাত ওঠানামা, হাঁটু-বাউন্স
  const { p, set } = mk(), s = S(u), b = Math.abs(S(u, 2));
  set("hips", qAxis("z", 7 * s), qAxis("y", 12 * s)); set("spine", qAxis("z", -6 * s), qAxis("y", -10 * s)); set("neck", qAxis("z", 5 * s));
  set("hipL", qAxis("x", -10 - 14 * Math.max(0, s))); set("hipR", qAxis("x", -10 - 14 * Math.max(0, -s))); set("kneeL", qAxis("x", 14 + 34 * b + 16 * Math.max(0, s))); set("kneeR", qAxis("x", 14 + 34 * b + 16 * Math.max(0, -s)));
  set("shoulderL", qAxis("z", 40 + 70 * Math.max(0, s)), qAxis("x", -20)); set("shoulderR", qAxis("z", -(40 + 70 * Math.max(0, -s))), qAxis("x", -20));
  set("elbowL", qAxis("x", -30 - 24 * b)); set("elbowR", qAxis("x", -30 - 24 * b)); p.rootT = [0.02 * h * s, -0.02 * h * b, 0]; return p;
}
export type Action3D = { id: string; label: string; period: number; pose: (u: number, h?: number) => Pose };
export const ACTIONS: Action3D[] = [
  { id: "wave", label: "👋 হাত নাড়া", period: 1.2, pose: wavePose }, { id: "clap", label: "👏 তালি", period: 1.0, pose: clapPose }, { id: "talk", label: "🗣 কথা", period: 2.4, pose: talkPose },
  { id: "jump", label: "🦘 লাফ", period: 1.2, pose: jumpPose }, { id: "sit", label: "🪑 বসা", period: 3, pose: sitPose }, { id: "sleep", label: "😴 ঘুম", period: 4, pose: sleepPose }, { id: "dance", label: "💃 নাচ", period: 1.2, pose: dancePose },
];
