// হ্যান্ড-ড্রয়িং ইঞ্জিনের টেস্ট: প্রকৃত ছবি (দাদু) থেকে রেখা বের করে সময়-পরিকল্পনা ও ফ্রেম যাচাই
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { celShade, buildPaint, DEFAULTS, DrawSettings, STAGE_H, STAGE_W, buildPlan, doneAt, extractStrokes, frameShapes, paperShapes, posAt, strokeLen } from "../src/lib/handDraw";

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
  assert.ok(mid.length >= 2 && mid.every((m) => m.pw <= W && m.u >= 0 && m.u + m.pw <= W && m.v + m.ph <= H), "মাঝপথে রঙ-ভরা সারি");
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
// রঙ-এলাকা: তিন রঙের ব্লক + জমি → এলাকা ভাগ হয়, পেছনের জমি শেষে, প্রতিটি ঘর একবারই
{ const w = 120, h = 80, im = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; let c = [240, 240, 235]; if (x > 20 && x < 55 && y > 15 && y < 65) c = [220, 30, 30]; else if (x > 65 && x < 100 && y > 15 && y < 40) c = [30, 60, 220]; else if (x > 65 && x < 100 && y >= 40 && y < 65) c = [240, 200, 20]; im[i] = c[0]; im[i + 1] = c[1]; im[i + 2] = c[2]; im[i + 3] = 255; }
  const pa = buildPaint(im, w, h); assert.ok(pa.regions >= 4, "এলাকা " + pa.regions);
  let cells = 0, seen = new Set<string>(); for (const [r, c0, c1] of pa.runs) for (let c = c0; c < c1; c++) { const k = r + "," + c; assert.ok(!seen.has(k), "ঘর দুবার"); seen.add(k); cells++; } assert.equal(cells, pa.N); assert.equal(pa.N, pa.cols * pa.rows);
  const first = pa.runs[0], last = pa.runs[pa.runs.length - 1]; assert.ok(first[1] > 0 || first[0] > 0 || pa.runs.length > 4, "প্রথম এলাকা জমি নয়"); void last;
  const cx = pa.cols / 2; void cx;
  // জমি (বাইরের কোণ) সব রঙিন ব্লকের পরে আঁকা হয়
  const at = (xf: number, yf: number) => pa.runs.findIndex(([r, c0, c1]) => r === Math.floor(yf * pa.rows) && Math.floor(xf * pa.cols) >= c0 && Math.floor(xf * pa.cols) < c1);
  const iBg = at(0.02, 0.02), iRed = at(0.3, 0.5), iBlue = at(0.7, 0.35), iYel = at(0.7, 0.75);
  assert.ok(iRed >= 0 && iBlue >= 0 && iYel >= 0 && iBg > Math.max(iRed, iBlue, iYel), `জমি শেষে: ${iBg} vs ${iRed},${iBlue},${iYel}`);
  // স্বচ্ছ অংশ রঙ-ভরায় বাদ
  const tr = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { tr[i * 4] = 200; tr[i * 4 + 3] = i % w < 60 ? 255 : 0; } const pt = buildPaint(tr, w, h); assert.ok(pt.N > 0 && pt.N < pt.cols * pt.rows * 0.7, "স্বচ্ছ ঘর বাদ"); }
// ফাঁকা (পুরো সাদা) ছবিতেও ক্র্যাশ নয়
{ const blank = new Uint8Array(100 * 100 * 4).fill(255), e = extractStrokes(blank, 100, 100), p = buildPlan(e, DEFAULTS); assert.equal(e.strokes.length, 0);
  const sh = frameShapes(p, 3, { st: DEFAULTS, imgKey: "k", imgW: 100, imgH: 100 }); assert.ok(Array.isArray(sh)); }
// কাগজ ও রং
for (const bg of ["paper", "notebook", "canvas"] as const) { const s = paperShapes(bg); assert.ok(s.length >= 2 && JSON.stringify(s).indexOf("NaN") < 0); }
assert.ok(STAGE_W === 1280 && STAGE_H === 720);
console.log(`✅ হ্যান্ড-ড্রয়িং টেস্ট পাস (${ex.strokes.length}টি রেখা, আউটলাইন ${ex.outlineCount})`);

// ---- পেন্সিল-স্কেচ ফিল্টার ও "অতি বেশি" খুঁটিনাটি ----
(async () => {
  const { pencilSketch, extractStrokes, DEFAULTS } = await import("../src/lib/handDraw");
  const assert = (await import("node:assert")).default;
  const W = 120, H = 90, px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, d = (x - 60) ** 2 / 1600 + (y - 45) ** 2 / 900, inside = d < 1; const v = inside ? 40 + 160 * (x / W) : 235; px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = x < 8 ? 0 : 255; }
  const sk = pencilSketch(px, W, H);
  assert.equal(sk.length, px.length);
  let dark = 0, light = 0, alphaOk = true; for (let i = 0; i < W * H; i++) { if (sk[i * 4 + 3] !== 255) alphaOk = false; if (sk[i * 4] < 120) dark++; else if (sk[i * 4] > 220) light++; }
  assert.ok(alphaOk, "স্কেচ অস্বচ্ছ হতে হবে");
  assert.ok(dark > 50 && light > 1000, "স্কেচে গাঢ় ও সাদা দুটোই থাকবে");
  for (let y = 0; y < H; y++) for (let x = 0; x < 6; x++) assert.equal(sk[(y * W + x) * 4], 255, "স্বচ্ছ অংশ সাদা");
  // fine মোড: ৪ পিক্সেল মোটা কালো দাগ → একটিই রেখা, দাগের মাঝ বরাবর (দ্বিগুণ কিনারা নয়)
  const L = 200, M = 120, ln = new Uint8Array(L * M * 4).fill(255);
  for (let y = 58; y < 62; y++) for (let x = 20; x < 180; x++) { const i = (y * L + x) * 4; ln[i] = ln[i + 1] = ln[i + 2] = 20; }
  const f = extractStrokes(ln, L, M, { detail: 1, fine: true }), horiz = f.strokes.filter((st) => st.length >= 2 && Math.abs(st[0][1] - st[st.length - 1][1]) < 3 && Math.hypot(st[0][0] - st[st.length - 1][0], 0) > 60);
  assert.equal(horiz.length, 1, "মোটা দাগ = একটি রেখা");
  const ys = horiz[0].map((q) => q[1]), my = ys.reduce((x, y) => x + y, 0) / ys.length; assert.ok(Math.abs(my - 59.5) < 2.5, "রেখা দাগের মাঝ বরাবর: " + my);
  assert.equal(DEFAULTS.style, "color");
  console.log("✅ draw: পেন্সিল-স্কেচ ও fine-খুঁটিনাটি");
})();

// ---- হ্যাচিং: সাদা-কালো মোডে ছায়ার দাগ আঁকা হয়, রঙিন মোডে নয় ----
(async () => {
  const { extractStrokes, buildPlan, frameShapes, DEFAULTS } = await import("../src/lib/handDraw");
  const assert = (await import("node:assert")).default;
  const W = 140, H = 110, px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, d = (x - 70) ** 2 / 2000 + (y - 55) ** 2 / 1200, v = d < 1 ? 60 + 90 * d : 240; px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255; }
  const ex = extractStrokes(px, W, H, { detail: 1, fine: true });
  assert.ok(ex.hatch && ex.hatch.length >= 1 && ex.hatch.reduce((n, c) => n + c.length, 0) > 20, "গাঢ় অংশে হ্যাচিং দাগ থাকবে: " + ex.hatch?.length);
  assert.ok(ex.hatch!.every((c) => c.length >= 2 && c.every(([x, y]) => x >= 0 && y >= 0 && x < ex.w && y < ex.h)), "দাগ ছবির ভেতরে");
  const bw = buildPlan(ex, { ...DEFAULTS, style: "bw" }), col = buildPlan(ex, { ...DEFAULTS, style: "color" });
  assert.equal(col.hatchFrom, col.strokes.length, "রঙিন মোডে হ্যাচিং নেই");
  assert.equal(bw.strokes.length, ex.strokes.length + ex.hatch!.length);
  assert.equal(bw.hatchFrom, ex.strokes.length);
  assert.ok(bw.ends[bw.ends.length - 1] <= bw.drawEnd + 1e-6 && bw.drawEnd < bw.paintStart, "সময়-ক্রম ঠিক");
  const mid = frameShapes(bw, bw.drawEnd - 0.01, { st: { ...DEFAULTS, style: "bw" }, imgKey: "k", imgW: 100, imgH: 80 });
  assert.ok(mid.filter((s: any) => s.t === "path" || s.d).length >= 2, "আউটলাইন ও হ্যাচিং দুই আলাদা পথ");
  console.log("✅ draw: হ্যাচিং (সাদা-কালো মোডে যোগ, রঙিনে নয়)");
})();

// ---- জাপানি অ্যানিমে ধাঁচ (celShade) ----
{
  const W = 64, H = 48, px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, left = x < W / 2; px[i] = left ? 210 + (y % 5) : 40; px[i + 1] = left ? 60 + (x % 4) : 90; px[i + 2] = left ? 50 : 200 - (y % 3); px[i + 3] = 255; }
  const o = celShade(px, W, H, 5);
  assert.equal(o.length, W * H * 4, "celShade: আকার");
  assert.ok(o.every((v, i) => i % 4 !== 3 || v === 255), "celShade: স্বচ্ছতা নেই");
  const at = (x: number, y: number) => { const i = (y * W + x) * 4; return [o[i], o[i + 1], o[i + 2]]; };
  assert.ok(at(5, 5)[0] > at(5, 5)[2] + 60 && at(W - 5, 5)[2] > at(W - 5, 5)[0] + 60, "celShade: দুই রঙের কিনারা বজায়");
  assert.ok(Math.abs(at(5, 5)[0] - at(10, 40)[0]) < 12, "celShade: একই অংশ সমতল");
  const flat = new Uint8Array(16 * 16 * 4).fill(235), f = celShade(flat, 16, 16, 5);
  assert.ok(f.every((v, i) => i % 4 === 3 ? v === 255 : Math.abs(v - 235) <= 1), "celShade: রঙহীন কাগজ মসৃণ থাকে");
  console.log("✅ draw: অ্যানিমে সেল-শেড (কিনারা, সমতল রং, মসৃণ কাগজ)");
}
