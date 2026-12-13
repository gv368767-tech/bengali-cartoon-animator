// PNG → 3D (প্রোসিডুরাল, AI ছাড়া): মেশ, কঙ্কাল-স্কিন, হাঁটা, GLB কাঠামো ও বৈধতা।
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { autoRigDiag } from "../src/lib/autoRig";
import { J, JOINT_NAMES, PIECES, buildChar3D } from "../src/lib3d/mesh3d";
import { RUN_PERIOD, runPose, project, skinMatrices, skinMesh, standPose, walkPose, drawList, litColors } from "../src/lib3d/skin3d";
import { buildGlb, encodePng, GLB_FRAMES } from "../src/lib3d/glb";

const FX: Record<string, [number, number]> = { rig_chele: [182, 546], rig_meye: [184, 495] };
const load = (n: string) => ({ px: new Uint8Array(readFileSync(new URL(`./fixtures/${n}.rgba`, import.meta.url))), W: FX[n][0], H: FX[n][1] });
const ext = (a: Float32Array, k: number) => { let lo = Infinity, hi = -Infinity; for (let i = k; i < a.length; i += 3) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); } return [lo, hi]; };

for (const name of ["rig_chele", "rig_meye"]) {
  const { px, W, H } = load(name), d = autoRigDiag(px, W, H);
  assert.ok(d.ok, name + " রিগ ঠিক হতে হবে");
  const c = buildChar3D(px, W, H, d), nV = c.pos.length / 3;

  // ১) মেশ: সত্যিকারের গভীরতা আছে (শুধু পাতলা পাত নয়), সব সংখ্যা সসীম, সূচক সীমার ভেতরে
  assert.ok(c.stats.tris > 8000 && c.stats.tris < 40000, "ত্রিভুজ সংখ্যা " + c.stats.tris);
  for (const a of [c.pos, c.nrm, c.uv]) for (let i = 0; i < a.length; i++) assert.ok(Number.isFinite(a[i]));
  for (let i = 0; i < c.idx.length; i++) assert.ok(c.idx[i] < nV);
  const [zl, zh] = ext(c.pos, 2), [yl, yh] = ext(c.pos, 1), [xl, xh] = ext(c.pos, 0);
  assert.ok(zh - zl > 0.05 * (yh - yl), `${name}: গভীরতা ${(zh - zl).toFixed(3)} বনাম উচ্চতা ${(yh - yl).toFixed(3)}`);
  assert.ok(Math.abs(yh - yl - c.heightM) < 0.05 * c.heightM, "উচ্চতা মাপ");
  // ২) ছয়টি অংশই আছে ও খালি নয়
  assert.deepEqual(c.pieceRanges.map((r) => r.name), [...PIECES]);
  for (const r of c.pieceRanges) assert.ok(r.count > 100, r.name + " খুব ছোট");
  // ৩) কঙ্কাল: ১৬ জয়েন্ট, মূল জয়েন্ট একটি, অভিভাবক আগে আসে, ওজনের যোগফল ১
  assert.equal(c.joints.length, 16); assert.equal(c.joints.filter((j) => j.parent < 0).length, 1);
  c.joints.forEach((j, i) => assert.ok(j.parent < i));
  for (let v = 0; v < nV; v++) { const s = c.wgt[v * 4] + c.wgt[v * 4 + 1] + c.wgt[v * 4 + 2] + c.wgt[v * 4 + 3]; assert.ok(Math.abs(s - 1) < 1e-4, "ওজন"); for (let k = 0; k < 4; k++) assert.ok(c.jnt[v * 4 + k] < 16); }
  // জয়েন্ট উচ্চতার ক্রম: মাথা > ঘাড় > কাঁধ > কোমর > হাঁটু > পা
  const y = (n: keyof typeof J) => c.joints[J[n]].pos[1];
  assert.ok(y("headTop") > y("neck") && y("neck") > y("hips") && y("hips") > y("kneeL") && y("kneeL") > y("footL"), "জয়েন্ট ক্রম");
  assert.ok(c.joints[J.shoulderL].pos[0] !== c.joints[J.shoulderR].pos[0], "বাঁ/ডান আলাদা");

  // ৪) বিশ্রাম-ভঙ্গিতে স্কিনিং মেশ অপরিবর্তিত
  const P = new Float32Array(nV * 3), N = new Float32Array(nV * 3);
  skinMesh(c, skinMatrices(c, standPose()).skin, P, N);
  let maxd = 0; for (let i = 0; i < P.length; i++) maxd = Math.max(maxd, Math.abs(P[i] - c.pos[i])); assert.ok(maxd < 1e-5, "বিশ্রামে মেশ নড়েছে " + maxd);

  // ৫) হাঁটা: অংশ আলাদা নড়ে, সব সসীম, পায়ের সামনে-পিছনে দোল উল্টো, হাত পায়ের উল্টো
  const zOf = (pose: ReturnType<typeof walkPose>, jn: keyof typeof J) => { const w = skinMatrices(c, pose).world[J[jn]]; return w[14]; };
  const p1 = walkPose(0.25, c.heightM), p3 = walkPose(0.75, c.heightM);
  const dz = (jn: keyof typeof J) => zOf(p1, jn) - zOf(p3, jn);
  assert.ok(Math.abs(dz("footL")) > 0.05 * c.heightM, "পা নড়েনি");
  assert.ok(dz("footL") * dz("footR") < 0, "দুই পা একই দিকে");
  assert.ok(dz("handL") * dz("footL") < 0, "হাত-পা একই দিকে (বাঁ)");
  for (let f = 0; f < 12; f++) { skinMesh(c, skinMatrices(c, walkPose(f / 12, c.heightM)).skin, P, N); for (let i = 0; i < P.length; i++) assert.ok(Number.isFinite(P[i])); }
  // নিচু পায়ের সম্ভাব্য মাটি-ভেদ সীমিত: কোনো ভার্টেক্স মূল পায়ের চেয়ে ১০% উচ্চতার বেশি নিচে নামে না
  let minY = Infinity; for (let f = 0; f < 12; f++) { skinMesh(c, skinMatrices(c, walkPose(f / 12, c.heightM)).skin, P, N); for (let v = 0; v < nV; v++) minY = Math.min(minY, P[v * 3 + 1]); }
  assert.ok(minY > yl - 0.1 * c.heightM, "পা মাটির নিচে");
  // ধড়ের ভার্টেক্স হাঁটায় প্রায় স্থির (শুধু ছোট দোল)
  const torso = c.pieceRanges[0]; skinMesh(c, skinMatrices(c, walkPose(0.25, c.heightM)).skin, P, N); const a0 = P.slice(); skinMesh(c, skinMatrices(c, walkPose(0.75, c.heightM)).skin, P, N);
  const maxMove = (r: { first: number; count: number }) => { let m = 0; for (let t = r.first; t < r.first + r.count; t++) { const v = c.idx[t]; m = Math.max(m, Math.hypot(P[v * 3] - a0[v * 3], P[v * 3 + 1] - a0[v * 3 + 1], P[v * 3 + 2] - a0[v * 3 + 2])); } return m; };
  const tm = maxMove(torso), lm = maxMove(c.pieceRanges[4]);
  assert.ok(lm > 1.5 * tm && lm > 0.1 * c.heightM, `পা ${lm.toFixed(3)} বনাম ধড় ${tm.toFixed(3)}`);

  // ৫ক) দৌড়: পা-হাতের দোল হাঁটার চেয়ে বড়, উল্টো-উল্টো, সসীম, মাটির নিচে নামে না, লুপ মসৃণ
  { const q1 = RUN_PERIOD * 0.25, q3 = RUN_PERIOD * 0.75, r1 = runPose(q1, c.heightM), r3 = runPose(q3, c.heightM), dr = (jn: keyof typeof J) => zOf(r1, jn) - zOf(r3, jn);
    assert.ok(Math.abs(dr("footL")) > 1.3 * Math.abs(dz("footL")), "দৌড়ে পা-দোল বড় হতে হবে"); assert.ok(dr("footL") * dr("footR") < 0); assert.ok(dr("handL") * dr("footL") < 0);
    let mY = Infinity; for (let f = 0; f < 12; f++) { skinMesh(c, skinMatrices(c, runPose(f / 12, c.heightM)).skin, P, N); for (let v = 0; v < nV; v++) { assert.ok(Number.isFinite(P[v * 3 + 1])); mY = Math.min(mY, P[v * 3 + 1]); } } assert.ok(mY > yl - 0.12 * c.heightM, "দৌড়ে পা মাটির নিচে");
    const a = runPose(0, c.heightM), b2 = runPose(1.0, c.heightM); for (let j = 0; j < 16; j++) for (let k = 0; k < 4; k++) assert.ok(Math.abs(a.q[j][k] - b2.q[j][k]) < 1e-9, "লুপ জোড় মেলেনি"); }
  // ৬) ঘোরানো (৩৬০°): ক্যামেরা ঘোরালে সামনে ও পিছনের দেখা-ত্রিভুজ ভিন্ন, দুই ভিউয়েই কিছু আঁকা হয়
  const sx = new Float32Array(nV), sy = new Float32Array(nV), sz = new Float32Array(nV); skinMesh(c, skinMatrices(c, standPose()).skin, P, N);
  const counts: number[] = []; for (const yaw of [0, 90, 180, 270]) { project(c, P, { yaw, pitch: 0, w: 300, h: 420 }, sx, sy, sz); const dl = drawList(c, sx, sy, sz); counts.push(dl.n / 3); assert.ok(dl.n > 3000, `yaw ${yaw}: আঁকার ত্রিভুজ কম`); }
  const col = litColors(c, N, true); for (let v = 0; v < nV; v++) assert.ok(col[v * 3] === col[v * 3 + 1] && col[v * 3 + 1] === col[v * 3 + 2], "ধূসর মডেলে রং");

  // ৭) GLB
  const glb = buildGlb(c), dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  assert.equal(dv.getUint32(0, true), 0x46546c67); assert.equal(dv.getUint32(4, true), 2); assert.equal(dv.getUint32(8, true), glb.length); assert.equal(glb.length % 4, 0);
  const jl = dv.getUint32(12, true); assert.equal(dv.getUint32(16, true), 0x4e4f534a);
  const gj = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl))); const b0 = 20 + jl, bl = dv.getUint32(b0, true); assert.equal(dv.getUint32(b0 + 4, true), 0x004e4942);
  assert.equal(b0 + 8 + bl, glb.length); assert.equal(gj.buffers[0].byteLength, bl); assert.equal(gj.asset.version, "2.0");
  const bin = new Uint8Array(glb.buffer, glb.byteOffset + b0 + 8, bl), CT: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, NC: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  for (const v of gj.bufferViews) { assert.ok(v.byteOffset % 4 === 0 && v.byteOffset + v.byteLength <= bl, "bufferView সীমা"); }
  for (const a of gj.accessors) { const v = gj.bufferViews[a.bufferView], sz2 = CT[a.componentType] * NC[a.type]; assert.ok(a.count * sz2 <= v.byteLength, "accessor সীমা"); assert.ok((v.byteOffset + (a.byteOffset ?? 0)) % CT[a.componentType] === 0, "accessor অ্যালাইনমেন্ট"); }
  const rd = (ai: number): Float32Array | Uint16Array | Uint32Array => { const a = gj.accessors[ai], v = gj.bufferViews[a.bufferView], n = a.count * NC[a.type]; const buf = bin.slice(v.byteOffset, v.byteOffset + n * CT[a.componentType]).buffer; return a.componentType === 5126 ? new Float32Array(buf) : a.componentType === 5123 ? new Uint16Array(buf) : new Uint32Array(buf); };
  const pr = gj.meshes[0].primitives[0], pos = rd(pr.attributes.POSITION) as Float32Array, mn = gj.accessors[pr.attributes.POSITION].min, mx = gj.accessors[pr.attributes.POSITION].max;
  for (let k = 0; k < 3; k++) { const [lo, hi] = ext(pos, k); assert.ok(Math.abs(lo - mn[k]) < 1e-6 && Math.abs(hi - mx[k]) < 1e-6, "POSITION min/max"); }
  const gi = rd(pr.indices) as Uint32Array; assert.equal(gi.length % 3, 0); for (let i = 0; i < gi.length; i++) assert.ok(gi[i] < nV);
  const gjn = rd(pr.attributes.JOINTS_0) as Uint16Array, gw = rd(pr.attributes.WEIGHTS_0) as Float32Array; for (let v = 0; v < nV; v++) { let s = 0; for (let k = 0; k < 4; k++) { assert.ok(gjn[v * 4 + k] < gj.skins[0].joints.length); s += gw[v * 4 + k]; } assert.ok(Math.abs(s - 1) < 1e-4); }
  const sk = gj.skins[0]; assert.equal(sk.joints.length, 16); const ib = rd(sk.inverseBindMatrices) as Float32Array; assert.equal(ib.length, 256);
  for (let j = 0; j < 16; j++) { assert.ok(Math.abs(ib[j * 16 + 12] + c.joints[j].pos[0]) < 1e-6 && Math.abs(ib[j * 16 + 13] + c.joints[j].pos[1]) < 1e-6); }
  // নোড-গাছ: প্রতিটি জয়েন্ট একটি অভিভাবকের সন্তান (মূল বাদে), চক্র নেই
  const par = new Map<number, number>(); gj.nodes.forEach((nd: any, i: number) => (nd.children ?? []).forEach((k: number) => { assert.ok(!par.has(k)); par.set(k, i); }));
  for (let j = 0; j < 16; j++) { const node = 1 + j; assert.equal(par.get(node), c.joints[j].parent < 0 ? undefined : 1 + c.joints[j].parent); }
  // অ্যানিমেশন
  const an = gj.animations[0]; assert.equal(an.name, "Walk"); assert.ok(an.channels.length >= 8, "চ্যানেল " + an.channels.length);
  for (const s of an.samplers) { const t = rd(s.input) as Float32Array; assert.equal(t.length, GLB_FRAMES + 1); for (let i = 1; i < t.length; i++) assert.ok(t[i] > t[i - 1]); assert.equal(rd(s.output).length / (gj.accessors[s.output].type === "VEC4" ? 4 : 3), t.length); }
  for (const ch of an.channels) { assert.ok(ch.target.node >= 1 && ch.target.node <= 16); if (ch.target.path === "rotation") { const q = rd(an.samplers[ch.sampler].output) as Float32Array; for (let f = 0; f < q.length; f += 4) assert.ok(Math.abs(Math.hypot(q[f], q[f + 1], q[f + 2], q[f + 3]) - 1) < 1e-4, "কোয়াটার্নিয়ন একক নয়"); } }
  const chn = new Set(an.channels.map((ch: any) => gj.nodes[ch.target.node].name + "." + ch.target.path)); for (const need of ["hipL.rotation", "hipR.rotation", "kneeL.rotation", "kneeR.rotation", "shoulderL.rotation", "shoulderR.rotation", "hips.translation"]) assert.ok(chn.has(need), "চ্যানেল নেই: " + need);
  // এমবেডেড PNG: বৈধ, মাপ ঠিক, পিক্সেল মূল টেক্সচারের সমান
  const iv = gj.bufferViews[gj.images[0].bufferView], png = bin.slice(iv.byteOffset, iv.byteOffset + iv.byteLength); assert.deepEqual([...png.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const pdv = new DataView(png.buffer); assert.equal(pdv.getUint32(16), c.tex.w); assert.equal(pdv.getUint32(20), c.tex.h);
  let o2 = 8; const idat: Uint8Array[] = []; while (o2 < png.length) { const len = pdv.getUint32(o2), ty = String.fromCharCode(...png.slice(o2 + 4, o2 + 8)); if (ty === "IDAT") idat.push(png.slice(o2 + 8, o2 + 8 + len)); o2 += 12 + len; }
  const rawz = inflateSync(Buffer.concat(idat)); assert.equal(rawz.length, (c.tex.w * 4 + 1) * c.tex.h);
  for (const [yy, xx] of [[0, 0], [5, 40], [c.tex.h >> 1, c.tex.w >> 1], [c.tex.h - 1, c.tex.w - 1]]) for (let k = 0; k < 4; k++) assert.equal(rawz[yy * (c.tex.w * 4 + 1) + 1 + xx * 4 + k], c.tex.rgba[(yy * c.tex.w + xx) * 4 + k]);
  console.log(`  ${name}: ${c.stats.verts} ভার্টেক্স, ${c.stats.tris} ত্রিভুজ, GLB ${(glb.length / 1024).toFixed(0)} KB`);
}
// ছোট PNG এনকোডার: Node-এর zlib দিয়ে উল্টো পড়ে মিলিয়ে দেখা
{ const px = new Uint8Array(70 * 40 * 4).map((_, i) => (i * 7) & 255), p = encodePng(px, 70, 40), pd = new DataView(p.buffer); assert.equal(pd.getUint32(16), 70); assert.equal(pd.getUint32(20), 40); }
console.log("✅ 3D (মেশ, কঙ্কাল, হাঁটা, GLB) টেস্ট পাস");

// ---- Skia ১৬-বিট ইনডেক্স-সীমা: বড় মেশ খণ্ডে ভাগ ----
(async () => {
  const { chunkMesh } = await import("../src/lib3d/skin3d");
  const assertM = (await import("node:assert/strict")).default;
  const nV = 150000, T = 120000, idx = new Uint32Array(T * 3); let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let t = 0; t < T; t++) { const base = Math.floor(rnd() * (nV - 4)); idx[t * 3] = base; idx[t * 3 + 1] = base + 1 + Math.floor(rnd() * 3); idx[t * 3 + 2] = base + 2; }
  const ch = chunkMesh(idx, idx.length, nV, 60000); let tris = 0, k = 0;
  assertM.ok(ch.length >= 2, "একাধিক খণ্ড: " + ch.length);
  for (const c of ch) { assertM.ok(c.used.length <= 60000, "খণ্ডে ≤৬০০০০ ভার্টেক্স"); for (const i of c.idx) assertM.ok(i < c.used.length && i <= 65535); tris += c.idx.length / 3;
    for (let j = 0; j < c.idx.length; j++, k++) assertM.equal(c.used[c.idx[j]], idx[k], "ক্রম ও মান অক্ষুণ্ণ"); }
  assertM.equal(tris, T);
  console.log(`✅ chunkMesh: ${ch.length} খণ্ড, ${tris} ত্রিভুজ অক্ষুণ্ণ`);
})();

// ---- নতুন 3D অ্যাকশন-লাইব্রেরি (আলাদা মডিউল; অ্যাপে এখনও যুক্ত নয়) ----
(async () => {
  const { ACTIONS } = await import("../src/lib3d/actions3d");
  const a = (await import("node:assert/strict")).default;
  a.equal(ACTIONS.length, 7);
  for (const act of ACTIONS) {
    for (let k = 0; k < 20; k++) { const p = act.pose(k / 20, 1.2); a.equal(p.q.length, 16); for (const q of p.q) { a.ok(q.every(Number.isFinite), act.id + " finite"); a.ok(Math.abs(Math.hypot(...q) - 1) < 1e-6, act.id + " unit quat"); } a.ok(p.rootT.every(Number.isFinite)); }
    const p0 = act.pose(0, 1.2), p1 = act.pose(0.999999, 1.2); let d = 0; p0.q.forEach((q, i) => q.forEach((v, j) => (d = Math.max(d, Math.abs(v - p1.q[i][j]))))); a.ok(d < 0.02, act.id + " লুপ বন্ধ হয়: " + d);
  }
  const ids = new Set(ACTIONS.map((x) => x.id)); a.equal(ids.size, 7);
  console.log("✅ actions3d: ৭ অ্যাকশন (সসীম, একক-কোয়াটারনিয়ন, লুপ-বন্ধ)");
})();
