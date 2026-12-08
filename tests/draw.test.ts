// হ্যান্ড-ড্রয়িং ইঞ্জিনের টেস্ট: প্রকৃত ছবি (দাদু) থেকে রেখা বের করে সময়-পরিকল্পনা ও ফ্রেম যাচাই
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULTS, DrawSettings, STAGE_H, STAGE_W, buildPlan, doneAt, extractStrokes, frameShapes, paperShapes, posAt, strokeLen } from "../src/lib/handDraw";

const W = 197, H = 500, px = readFileSync(__dirname + "/fixtures/draw_dadu.rgba");
const ex = extractStrokes(px, W, H, { maxSide: 360, detail: 0.8 });
assert.ok(ex.strokes.length > 80, "অনেক রেখা পাওয়া উচিত: " + ex.strokes.length);
assert.ok(ex.outlineCount > 10 && ex.outlineCount < ex.strokes.length, "আউটলাইন আগে, ডিটেইলস পরে");
for (const s of ex.strokes) { assert.ok(s.length >= 2); for (const [x, y] of s) assert.ok(x >= 0 && y >= 0 && x <= ex.w && y <= ex.h); }
// ছবির মূল আকার ঠিক আছে
assert.ok(Math.abs(ex.w / ex.h - W / H) < 0.02);
// আউটলাইন-ভাগ গড়ে ডিটেইলসের চেয়ে লম্বা
const avg = (a: typeof ex.strokes) => a.reduce((t, s) => t + strokeLen(s), 0) / Math.max(1, a.length);
assert.ok(avg(ex.strokes.slice(0, ex.outlineCount)) > avg(ex.strokes.slice(ex.outlineCount)), "বাইরের রেখা লম্বা");
// ডিটেইল বাড়ালে রেখা বাড়ে
assert.ok(extractStrokes(px, W, H, { maxSide: 360, detail: 1 }).strokes.length > extractStrokes(px, W, H, { maxSide: 360, detail: 0.1 }).strokes.length);

for (const seconds of [15, 30, 60]) for (const speed of ["slow", "normal", "fast"] as const) for (const mode of ["hand", "auto"] as const) {
  const st: DrawSettings = { ...DEFAULTS, seconds, speed, mode }, p = buildPlan(ex, st);
  assert.ok(p.drawEnd < p.paintStart && p.paintStart < p.paintEnd && p.paintEnd <= seconds * 0.95 && p.rows >= 8, `${seconds}/${speed}: ${p.drawEnd}`);
  for (let i = 1; i < p.starts.length; i++) assert.ok(p.starts[i] >= p.ends[i - 1] - 1e-9 && p.ends[i] > p.starts[i], "সময় ক্রমবর্ধমান");
  assert.equal(doneAt(p, 0), 0); assert.equal(doneAt(p, seconds), ex.strokes.length);
  let last = 0; for (let t = 0; t <= seconds; t += seconds / 120) { const d = doneAt(p, t); assert.ok(d >= last, "আঁকা রেখা কমে না"); last = d; }
  // কলমের ডগা চলমান ও সীমার ভেতরে; আঁকার সময় কলম নামানো
  let downSeen = false, moved = 0, prev: number[] | null = null;
  for (let t = 0.5; t < p.drawEnd; t += 0.1) { const ps = posAt(p, t); if (ps.down) downSeen = true; if (ps.tip) { assert.ok(Number.isFinite(ps.tip[0]) && Number.isFinite(ps.tip[1])); if (prev && (prev[0] !== ps.tip[0] || prev[1] !== ps.tip[1])) moved++; prev = ps.tip; } }
  assert.ok(downSeen && moved > 10, "কলম নড়ে");
  for (const t of [0, 1, seconds * 0.4, p.drawEnd, (p.paintStart + p.paintEnd) / 2, p.paintEnd + 0.1, seconds]) {
    const sh = frameShapes(p, t, { st, imgKey: "usr:draw_x", imgW: W, imgH: H });
    assert.ok(JSON.stringify(sh).indexOf("NaN") < 0 && JSON.stringify(sh).indexOf("null") < 0, "NaN নেই");
    const hasHand = sh.some((s) => s.t === "line" && s.w >= 90);
    if (mode === "auto") assert.ok(!hasHand, "অটো মোডে হাত নেই");
    if (mode === "hand" && t > 1 && t < p.paintEnd) assert.ok(hasHand, "হাত মোডে হাত আছে");
  }
  const endShapes = frameShapes(p, seconds, { st, imgKey: "usr:draw_x", imgW: W, imgH: H });
  const img = endShapes.find((s) => s.t === "img") as any; assert.ok(img && img.u === 0 && img.v === 0 && img.pw === W && img.ph === H, "শেষে সম্পূর্ণ মূল ছবি, অপরিবর্তিত");
  const mid = frameShapes(p, (p.paintStart + p.paintEnd) / 2, { st, imgKey: "usr:draw_x", imgW: W, imgH: H }).filter((s) => s.t === "img") as any[];
  assert.ok(mid.length >= 2 && mid.length <= p.rows + 1 && mid.every((m) => m.pw <= W && m.u >= 0 && m.u + m.pw <= W && m.v + m.ph <= H), "মাঝপথে রঙ-ভরা সারি");
  assert.ok(!frameShapes(p, 1, { st, imgKey: "k", imgW: W, imgH: H }).some((s) => s.t === "img"), "শুরুতে মূল ছবি লুকানো");
  { let prev = 0; for (let t = p.paintStart; t <= p.paintEnd; t += 0.25) { const n = frameShapes(p, t, { st, imgKey: "k", imgW: W, imgH: H }).filter((s) => s.t === "img").reduce((a, s: any) => a + s.pw * s.ph, 0); assert.ok(n >= prev - 2 * W * p.rows, "ফোটা ছবি কমে না"); prev = n; } }
}
// "baked" ধরলে ভেতরে বাদ পড়ে
{ const st = { ...DEFAULTS }, p = buildPlan(ex, st), t = p.drawEnd * 0.6, d = doneAt(p, t);
  const inkLen = (b?: number) => frameShapes(p, t, { st, imgKey: "k", imgW: W, imgH: H, baked: b }).reduce((a, x: any) => a + (x.t === "path" ? x.d.length : 0), 0), full = inkLen(), cut = inkLen(d - 3);
  assert.ok(cut < full / 3, "baked কাজ করে"); }
// ছবিটি আসলেই ক্রমে আঁকা হচ্ছে (শুধু স্থির ছবি নয়): আগের ও পরের ফ্রেমের রেখা-পথ আলাদা
{ const st = { ...DEFAULTS }, p = buildPlan(ex, st), a = JSON.stringify(frameShapes(p, 5, { st, imgKey: "k", imgW: W, imgH: H })), b = JSON.stringify(frameShapes(p, 10, { st, imgKey: "k", imgW: W, imgH: H }));
  assert.notEqual(a, b); assert.ok(b.length > a.length, "সময়ের সঙ্গে আঁকা বাড়ে"); }
// ফাঁকা (পুরো সাদা) ছবিতেও ক্র্যাশ নয়
{ const blank = new Uint8Array(100 * 100 * 4).fill(255), e = extractStrokes(blank, 100, 100), p = buildPlan(e, DEFAULTS); assert.equal(e.strokes.length, 0);
  const sh = frameShapes(p, 3, { st: DEFAULTS, imgKey: "k", imgW: 100, imgH: 100 }); assert.ok(Array.isArray(sh)); }
// কাগজ ও রং
for (const bg of ["paper", "notebook", "canvas"] as const) { const s = paperShapes(bg); assert.ok(s.length >= 2 && JSON.stringify(s).indexOf("NaN") < 0); }
assert.ok(STAGE_W === 1280 && STAGE_H === 720);
console.log(`✅ হ্যান্ড-ড্রয়িং টেস্ট পাস (${ex.strokes.length}টি রেখা, আউটলাইন ${ex.outlineCount})`);
