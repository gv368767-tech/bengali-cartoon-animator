import assert from "node:assert/strict";
import { buildRelief, foregroundMask } from "../src/lib3d/relief";
import { buildGlb } from "../src/lib3d/glb";
import { skinMatrices, skinMesh, standPose } from "../src/lib3d/skin3d";

(() => {
  const W = 160, H = 200, px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, dx = x - 80, dy = y - 100, inside = dx * dx / 3600 + dy * dy / 6400 < 1; // নীল পটভূমিতে লাল-হলুদ উপবৃত্ত + ভেতরে গর্ত-সদৃশ রেখা
    px[i] = inside ? (Math.abs(dx) < 4 ? 120 : 220) : 70; px[i + 1] = inside ? 150 : 140; px[i + 2] = inside ? 60 : 200; px[i + 3] = 255; }
  const fg = foregroundMask(px, W, H); let n = 0; for (const v of fg) n += v; assert.ok(n > 15000 && n < 25000, "mask area " + n);
  assert.equal(fg[0], 0); assert.equal(fg[100 * W + 80], 1);
  const m = buildRelief(px, W, H, { maxTris: 6000 });
  assert.ok(m.static && m.joints.length === 1 && m.texClay && m.stats.tris > 1000, "static relief mesh");
  for (const v of m.pos) assert.ok(Number.isFinite(v), "finite");
  for (const v of m.nrm) assert.ok(Number.isFinite(v));
  const nV = m.pos.length / 3; let zmin = 1e9, zmax = -1e9; for (let v = 0; v < nV; v++) { zmin = Math.min(zmin, m.pos[v * 3 + 2]); zmax = Math.max(zmax, m.pos[v * 3 + 2]); }
  assert.ok(zmax > 0.05 && zmin < -0.03, `সামনে-পেছনে গভীরতা ${zmin}..${zmax}`);
  for (const i of m.idx) assert.ok(i < nV, "index range");
  // বাইরের দিকে মুখ: সামনের ত্রিভুজ +z, মাঝের উপবৃত্তে কেন্দ্র-ভার
  let up = 0, tot = 0; for (let t = 0; t < m.idx.length; t += 3) { const a = m.idx[t], b = m.idx[t + 1], c = m.idx[t + 2]; const ax = m.pos[b * 3] - m.pos[a * 3], ay = m.pos[b * 3 + 1] - m.pos[a * 3 + 1], az = m.pos[b * 3 + 2] - m.pos[a * 3 + 2], bx = m.pos[c * 3] - m.pos[a * 3], by = m.pos[c * 3 + 1] - m.pos[a * 3 + 1], bz = m.pos[c * 3 + 2] - m.pos[a * 3 + 2]; const nz = ax * by - ay * bx; void az; void bz; tot++; if (nz > 0) up++; }
  assert.ok(up > tot * 0.35 && up < tot * 0.65, "সামনে/পেছনের মুখ প্রায় সমান: " + up + "/" + tot);
  const P = new Float32Array(nV * 3), N = new Float32Array(nV * 3), { skin } = skinMatrices(m, standPose()); skinMesh(m, skin, P, N); for (let i = 0; i < P.length; i++) assert.ok(Math.abs(P[i] - m.pos[i]) < 1e-4, "বিশ্রাম-অবস্থায় বদলায় না");
  for (const clay of [false, true]) { const glb = buildGlb(m, undefined, clay), dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength); assert.equal(dv.getUint32(0, true), 0x46546c67); assert.equal(dv.getUint32(8, true), glb.length);
    const jl = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl))); assert.ok(!json.animations, "স্থির মডেলে অ্যানিমেশন নেই"); assert.equal(json.skins[0].joints.length, 1); assert.equal(json.accessors[json.meshes[0].primitives[0].attributes.POSITION].count, nV); }
  // ব্যর্থতা-পথ: একরঙা ছবি → বাংলা ত্রুটি
  const flat = new Uint8Array(W * H * 4).fill(200); assert.throws(() => buildRelief(flat, W, H), /বস্তু/);
  console.log("✅ রিলিফ 3D টেস্ট পাস (মাস্ক, মেশ, গভীরতা, GLB স্থির, ত্রুটি-পথ)");
})();

// ---- সামনের ১৮০° (half) মোড ----
(() => {
  const W = 180, H = 220, px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, dx = x - 90, dy = y - 110, inside = dx * dx / 4900 + dy * dy / 8100 < 1; px[i] = inside ? 200 - Math.abs(dx) : 70; px[i + 1] = inside ? 140 : 140; px[i + 2] = inside ? 70 : 200; px[i + 3] = 255; }
  const full = buildRelief(px, W, H, { maxTris: 9000 }), half = buildRelief(px, W, H, { maxTris: 9000, half: true });
  const nV = half.pos.length / 3; for (const v of half.pos) assert.ok(Number.isFinite(v)); for (const v of half.nrm) assert.ok(Number.isFinite(v)); for (const i of half.idx) assert.ok(i < nV, "index");
  assert.equal(half.tex.h, H, "সামনের টেক্সচার একটাই (পেছনের অর্ধেক নেই)"); assert.equal(full.tex.h, 2 * H);
  // একই ত্রিভুজ-বাজেটে সামনের ঘরের মাপ ছোট = বেশি খুঁটিনাটি
  assert.ok(half.stats.step <= full.stats.step, `half step ${half.stats.step} <= full ${full.stats.step}`);
  let front = 0, backFlat = true; const zs = new Set<number>();
  for (let t = 0; t < half.idx.length; t += 3) { const a = half.idx[t], b = half.idx[t + 1], c = half.idx[t + 2], az = half.pos[a * 3 + 2], bz = half.pos[b * 3 + 2], cz = half.pos[c * 3 + 2];
    const ax = half.pos[b * 3] - half.pos[a * 3], ay = half.pos[b * 3 + 1] - half.pos[a * 3 + 1], bx = half.pos[c * 3] - half.pos[a * 3], by = half.pos[c * 3 + 1] - half.pos[a * 3 + 1]; if (ax * by - ay * bx > 0 && (az + bz + cz) / 3 > 0.02) front++;
    if (az < 0 && bz < 0 && cz < 0) zs.add(Math.round(az * 1e4)); }
  assert.ok(front > 500, "সামনের ত্রিভুজ"); assert.ok(zs.size <= 2, "পেছন সমতল (একটাই গভীরতা): " + zs.size);
  assert.ok(half.stats.tris < full.stats.tris * 1.5, "পেছন কম ত্রিভুজে");
  for (const clay of [false, true]) { const glb = buildGlb(half, undefined, clay), dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength); assert.equal(dv.getUint32(0, true), 0x46546c67); }
  void backFlat;
  console.log(`✅ রিলিফ half: ঘরের মাপ ${half.stats.step} (পূর্ণ ${full.stats.step}), ত্রিভুজ ${half.stats.tris} (পূর্ণ ${full.stats.tris})`);
})();
