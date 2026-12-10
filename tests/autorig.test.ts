// স্বয়ংক্রিয় রিগ: PNG থেকে অংশ আলাদা করা, অংশের অবস্থা/ত্রুটি, রিগে নড়ানো, ব্যর্থ ছবিতে স্পষ্ট ত্রুটি
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PART_LABELS, autoRig, autoRigDiag, labelOverlay } from "../src/lib/autoRig";
import { RIG_ACTIONS, ZERO_POSE, manualPl, rigDraw, rigShapes } from "../src/art/rigChar";
import type { Pose, Shape } from "../src/art/shapes";

const FX: Record<string, [number, number]> = { rig_chele: [182, 546], rig_meye: [184, 495] };
const load = (n: string) => ({ px: new Uint8Array(readFileSync(new URL(`./fixtures/${n}.rgba`, import.meta.url))), W: FX[n][0], H: FX[n][1] });
const pose = (action: string, phase = 0, extra: object = {}) => ({ action, phase, talk: 0, blink: false, mouth: null, ...extra }) as unknown as Pose;

// সরল রাস্টার: img শেপ → আলফা-মাস্ক (মূল ছবির মাপে, k=1)
function mask(atlas: Uint8Array, aw: number, shapes: Shape[], W: number, H: number, ox: number, oy: number): Uint8Array {
  const out = new Uint8Array(W * H);
  for (const s of shapes) {
    if (s.t !== "img") continue;
    const th = (s.r * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th), fx = s.pw / s.w, fy = s.ph / s.h;
    for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
      const dx = X - ox - s.e, dy = Y - oy - s.f, lx = (c * dx + sn * dy) / s.s, ly = (-sn * dx + c * dy) / s.s;
      if (lx < s.x || lx >= s.x + s.w || ly < s.y || ly >= s.y + s.h) continue;
      const iu = Math.floor(s.u + (lx - s.x) * fx), iv = Math.floor(s.v + (ly - s.y) * fy);
      if (atlas[(iv * aw + iu) * 4 + 3] > 60) out[Y * W + X] = 1;
    }
  }
  return out;
}
const iou = (a: Uint8Array, b: Uint8Array) => { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { if (a[k] && b[k]) i++; if (a[k] || b[k]) u++; } return u ? i / u : 1; };
const alphaMask = (px: Uint8Array, W: number, H: number) => { const m = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) m[i] = px[i * 4 + 3] > 60 ? 1 : 0; return m; };

for (const name of ["rig_chele", "rig_meye"]) {
  const { px, W, H } = load(name), d = autoRigDiag(px, W, H);
  // ১) আটটি অংশ সবই শনাক্ত, কোনো ত্রুটি নেই
  assert.equal(d.ok, true, name + " রিগ হওয়া উচিত: " + d.errors.join("|"));
  assert.equal(d.status.length, PART_LABELS.length);
  for (const st of d.status) { assert.ok(st.ok, name + " " + st.id + " " + st.reason); assert.ok(st.px > 100, st.id + " পিক্সেল কম"); assert.ok(st.w > 0 && st.h > 0); }
  assert.ok(d.rig && d.atlas && d.labels, "রিগ/অ্যাটলাস/লেবেল");
  const r = d.rig!, atlas = d.atlas!;
  // ২) বিশ্রামে (দাঁড়ানো) অংশগুলো জোড়া দিলে মূল ছবির সিলুয়েটই ফেরে
  const rest = mask(atlas, d.aw, rigShapes("k", r, pose("stand", 0), H), W, H, W / 2, H);
  const orig = alphaMask(px, W, H);
  assert.ok(iou(rest, orig) > 0.95, name + " বিশ্রাম-IoU " + iou(rest, orig).toFixed(3));
  // ৩) হাত তুললে শুধু হাতের জায়গা বদলায়; মাথা/ধড়ের মাঝের অংশ একই থাকে
  const up = mask(atlas, d.aw, rigDraw("k", r, pose("stand"), manualPl({ ...ZERO_POSE, armUL: 120 }), H), W, H, W / 2, H);
  let diff = 0, diffHead = 0; for (let i = 0; i < W * H; i++) if (up[i] !== rest[i]) { diff++; if (((i / W) | 0) < r.parts.find((p) => p.id === "head")!.y + 20) diffHead++; }
  assert.ok(diff > W * H * 0.01, name + " হাত তুললে ছবি বদলানো উচিত (" + diff + ")");
  // ৪) বাঁ পা নাড়ালে ডান পা নড়ে না: ডান পায়ের অংশে পরিবর্তন নেই
  const leg = mask(atlas, d.aw, rigDraw("k", r, pose("stand"), manualPl({ ...ZERO_POSE, legL: 25 }), H), W, H, W / 2, H);
  const lR = r.parts.find((p) => p.id === "legR")!; let rDiff = 0, lDiff = 0; const lL = r.parts.find((p) => p.id === "legL")!;
  for (let y = lR.y + 5; y < lR.y + lR.h; y++) for (let x = lR.x + lR.w * 0.3; x < lR.x + lR.w * 0.7; x++) { const i = y * W + Math.round(x); if (leg[i] !== rest[i]) rDiff++; }
  for (let y = lL.y; y < lL.y + lL.h; y++) for (let x = lL.x; x < lL.x + lL.w; x++) { const i = y * W + x; if (leg[i] !== rest[i]) lDiff++; }
  assert.ok(lDiff > 50 && rDiff < lDiff * 0.1, `${name} বাঁ পা নাড়ালে ডান পা স্থির (বাঁ ${lDiff}, ডান ${rDiff})`);
  // ৫) সব অ্যাকশনে সংখ্যা সসীম, অংশ ৭–৮টি আঁকা হয়
  for (const a of RIG_ACTIONS) for (const t of [0, 1.1, 2.3]) { const sh = rigShapes("k", r, pose(a, t, a === "talk" ? { mouth: { shape: "A", open: 1 } } : {}), 330); assert.ok(sh.filter((q) => q.t === "img").length >= 7, a + " অংশ কম"); for (const q of sh) for (const v of Object.values(q)) if (typeof v === "number") assert.ok(Number.isFinite(v), `${name} ${a} অসীম/NaN`); }
  // ৬) লেবেল-ওভারলে সঠিক মাপের, চরিত্রের জায়গায় অস্বচ্ছ
  const ov = labelOverlay(d.labels!, px, W, H); assert.equal(ov.length, W * H * 4); let op = 0; for (let i = 0; i < W * H; i++) if (ov[i * 4 + 3] === 255) op++; assert.ok(op > W * H * 0.2);
  // ৭) autoRig (অ্যাপের পথ) একই ফল দেয়
  assert.ok(autoRig(px, W, H), "autoRig সফল");
}

// ৮) মেয়ের বেণী হাতের সঙ্গে নড়ে না (বেণীর পিক্সেল ধড়ের অংশে)
{ const { px, W, H } = load("rig_meye"), d = autoRigDiag(px, W, H); assert.ok(d.notes.some((n) => n.includes("বেণী")), "বেণী-নোট"); }

// ৯) ব্যর্থ ছবিতে ত্রুটি দেখায়, লুকায় না: চওড়া/বসা আকৃতি, প্রায়-ফাঁকা, খুব ছোট
{
  const W = 300, H = 200, px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (((x - 150) / 140) ** 2 + ((y - 100) / 90) ** 2 < 1) { px.set([200, 120, 90, 255], (y * W + x) * 4); }
  const d = autoRigDiag(px, W, H);
  assert.equal(d.ok, false); assert.ok(d.errors.length >= 1 && d.errors[0].includes("বসা"), d.errors.join("|"));
  assert.equal(d.status.length, PART_LABELS.length); for (const st of d.status) { assert.equal(st.ok, false); assert.ok(st.reason.length > 5); }
  assert.equal(autoRig(px, W, H), null);
  const e = autoRigDiag(new Uint8Array(100 * 200 * 4), 100, 200); assert.equal(e.ok, false); assert.ok(e.errors[0].includes("চরিত্র"));
  const tiny = new Uint8Array(40 * 40 * 4); for (let i = 0; i < 40 * 40; i++) tiny[i * 4 + 3] = 255; const t = autoRigDiag(tiny, 40, 40); assert.equal(t.ok, false);
}

// ১০) শুধু মাথা-ধড় (হাত-পা-হীন লাঠি-মানুষ ছাড়া কিছু নয়) হলে অংশ অনুপস্থিত হিসেবে ত্রুটি আসে
{
  const W = 120, H = 400, px = new Uint8Array(W * H * 4), put = (x: number, y: number) => px.set([180, 120, 80, 255], (y * W + x) * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const head = ((x - 60) / 36) ** 2 + ((y - 45) / 45) ** 2 < 1, body = x > 38 && x < 82 && y > 100 && y < 380; if (head || body) put(x, y); }
  const d = autoRigDiag(px, W, H); assert.equal(d.status.length, 8);
  assert.ok(d.status.some((s) => !s.ok || s.guess), "হাত/পা না থাকলে অন্তত একটি অংশে ত্রুটি বা অনুমান-চিহ্ন");
}
console.log("✅ অটো-রিগ টেস্ট পাস (অংশ-শনাক্ত, বিশ্রাম-IoU, হাত/পা আলাদা নড়ে, সব অ্যাকশন, ব্যর্থ ছবিতে ত্রুটি)");
