// Windows ইন্টারফেসের স্বয়ংক্রিয় পরীক্ষা: সব ১৩ নতুন চরিত্র × সব অ্যানিমেশন আঁকা হয় কিনা, ত্রুটি নেই কিনা
import { chromium } from "playwright"; import { pathToFileURL } from "node:url"; import path from "node:path";
const b = await chromium.launch({ args: ["--allow-file-access-from-files"] }); const p = await b.newPage({ viewport: { width: 1360, height: 860 } });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto(pathToFileURL(path.resolve("index.html")).href); await p.waitForTimeout(1500);
const r = await p.evaluate(async () => {
  const st = window.__studio, out = { chars: 0, frames: 0, bad: [] };
  const ids = st.ASSETS.filter((a) => a.cat === "style2" || a.cat === "human" || a.cat === "hindu").map((a) => a.id);
  for (const id of ids) { st.addAsset(id); const a = st.ASSETS.find((x) => x.id === id); out.chars++;
    for (const act of a.actions) { const sc = st.movie.scenes[0]; const o = sc.objects[sc.objects.length - 1]; st.movie.scenes[0].objects[sc.objects.length - 1] = st.S.setAction(o, 0, act); st.setT(0.7); out.frames++; } }
  await new Promise((r) => setTimeout(r, 800)); st.setT(1.0);
  const c = document.getElementById("stage").getContext("2d").getImageData(0, 0, 1280, 720).data; let nz = 0; for (let i = 3; i < c.length; i += 4) if (c[i] > 0) nz++;
  out.painted = nz; return out; });
console.log(JSON.stringify(r)); await p.screenshot({ path: "smoke.png" }); await b.close();

// ৩D রিলিফ: নীল পটভূমিতে উপবৃত্ত ছবি → মডেল ও রেন্ডার (ব্রাউজারে আসল কোড-পথ)
const r3 = await p.evaluate(async () => { const W = 200, H = 260, px = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, dx = x - 100, dy = y - 130, ins = dx * dx / 5600 + dy * dy / 10000 < 1; px[i] = ins ? 220 : 70; px[i + 1] = ins ? 150 : 140; px[i + 2] = ins ? 60 : 200; px[i + 3] = 255; }
  const R = window.__relief; R.show(); await R.build(px, W, H); const img = R.renderRelief(R.hi ?? R.lo, { yaw: 30, pitch: 0, zoom: 1 }, true); let lit = 0; for (let i = 0; i < img.data.length; i += 4) if (img.data[i] > 60) lit++; return { tris: (R.hi ?? R.lo).stats.tris, lit, hi: !!R.hi, msg: document.getElementById("r3msg").textContent }; });
console.log(JSON.stringify(r3)); if (r3.tris < 2000 || r3.lit < 8000 || !r3.hi) { console.error("৩D রিলিফ পরীক্ষা ব্যর্থ", r3); process.exit(1); }
if (errs.length) { console.error("ত্রুটি:", errs.slice(0, 5)); process.exit(1); }
if (r.chars < 20 || r.frames < 100 || r.painted < 100000) { console.error("পরীক্ষা ব্যর্থ"); process.exit(1); }
console.log("✅ Windows UI পরীক্ষা পাস");
