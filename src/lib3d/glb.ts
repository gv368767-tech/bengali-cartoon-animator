// GLB (glTF 2.0 বাইনারি) এক্সপোর্টার — নিজস্ব, কোনো লাইব্রেরি ছাড়া, অফলাইন।
// মেশ + টেক্সচার + ১৬-জয়েন্ট কঙ্কাল + স্কিন-ওজন + ১ সেকেন্ডের লুপ-হাঁটা অ্যানিমেশন।
import type { Char3D } from "./mesh3d";
import { walkPose } from "./skin3d";

// ---- PNG এনকোডার (সংকোচনহীন "stored" ডিফ্লেট ব্লক; কোনো zlib লাগে না)
let CRC_T: Uint32Array | null = null;
function crc32(b: Uint8Array, init = 0xffffffff, fin = true): number {
  if (!CRC_T) { CRC_T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
  let c = init; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8);
  return fin ? (c ^ 0xffffffff) >>> 0 : c >>> 0;
}
export function encodePng(rgba: Uint8Array, w: number, h: number): Uint8Array {
  const rowLen = w * 4 + 1, raw = new Uint8Array(rowLen * h);
  for (let y = 0; y < h; y++) { raw[y * rowLen] = 0; raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * rowLen + 1); }
  const nBlocks = Math.max(1, Math.ceil(raw.length / 65535)), z = new Uint8Array(2 + raw.length + nBlocks * 5 + 4);
  let o = 0; z[o++] = 0x78; z[o++] = 0x01;
  for (let i = 0; i < nBlocks; i++) { const s = i * 65535, n = Math.min(65535, raw.length - s), last = i === nBlocks - 1 ? 1 : 0; z[o++] = last; z[o++] = n & 255; z[o++] = n >> 8; z[o++] = ~n & 255; z[o++] = (~n >> 8) & 255; z.set(raw.subarray(s, s + n), o); o += n; }
  let a = 1, b = 0; for (let i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; b = (b + a) % 65521; }
  const ad = ((b << 16) | a) >>> 0; z[o++] = ad >>> 24; z[o++] = (ad >>> 16) & 255; z[o++] = (ad >>> 8) & 255; z[o++] = ad & 255;
  const chunks: Uint8Array[] = [], u32 = (v: number) => new Uint8Array([v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
  const chunk = (type: string, data: Uint8Array) => { const t = new Uint8Array([...type].map((ch) => ch.charCodeAt(0))), body = new Uint8Array(4 + data.length); body.set(t, 0); body.set(data, 4); chunks.push(u32(data.length), body, u32(crc32(body))); };
  const ihdr = new Uint8Array(13); ihdr.set(u32(w), 0); ihdr.set(u32(h), 4); ihdr[8] = 8; ihdr[9] = 6;
  chunk("IHDR", ihdr); chunk("IDAT", z.subarray(0, o)); chunk("IEND", new Uint8Array(0));
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]); let tot = sig.length; for (const c of chunks) tot += c.length;
  const out = new Uint8Array(tot); out.set(sig, 0); let p = sig.length; for (const c of chunks) { out.set(c, p); p += c.length; } return out;
}

export const GLB_FRAMES = 24;
/** GLB বাইট তৈরি। png = টেক্সচারের PNG বাইট (না দিলে নিজস্ব এনকোডার)। */
export function buildGlb(c: Char3D, png?: Uint8Array, clay = false): Uint8Array {
  const nV = c.pos.length / 3, nJ = c.joints.length;
  const tx = clay && c.texClay ? c.texClay : c.tex, img = png ?? encodePng(tx.rgba, tx.w, tx.h);
  // ---- বাইনারি বাফার ও accessor
  const parts: { data: Uint8Array; target?: number }[] = [], views: any[] = [], acc: any[] = []; let off = 0;
  const addView = (data: Uint8Array, target?: number) => { const pad = (4 - (off % 4)) % 4; off += pad; parts.push({ data: new Uint8Array(pad) }); const v: any = { buffer: 0, byteOffset: off, byteLength: data.length }; if (target) v.target = target; views.push(v); parts.push({ data }); off += data.length; return views.length - 1; };
  const bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const addAcc = (data: ArrayBufferView, comp: number, type: string, count: number, target?: number, minmax?: [number[], number[]]) => { const a: any = { bufferView: addView(bytes(data), target), componentType: comp, count, type }; if (minmax) { a.min = minmax[0]; a.max = minmax[1]; } acc.push(a); return acc.length - 1; };
  const mm = (arr: ArrayLike<number>, n: number): [number[], number[]] => { const lo = new Array(n).fill(Infinity), hi = new Array(n).fill(-Infinity); for (let i = 0; i < arr.length; i++) { const k = i % n; if (arr[i] < lo[k]) lo[k] = arr[i]; if (arr[i] > hi[k]) hi[k] = arr[i]; } return [lo, hi]; };
  const aPos = addAcc(c.pos, 5126, "VEC3", nV, 34962, mm(c.pos, 3));
  const aNrm = addAcc(c.nrm, 5126, "VEC3", nV, 34962);
  const aUv = addAcc(c.uv, 5126, "VEC2", nV, 34962);
  const aJ = addAcc(c.jnt, 5123, "VEC4", nV, 34962);
  const w = new Float32Array(c.wgt); for (let v = 0; v < nV; v++) { const s = w[v * 4] + w[v * 4 + 1] + w[v * 4 + 2] + w[v * 4 + 3]; if (s > 0) for (let k = 0; k < 4; k++) w[v * 4 + k] /= s; else w[v * 4] = 1; }
  const aW = addAcc(w, 5126, "VEC4", nV, 34962);
  const aIdx = addAcc(c.idx, 5125, "SCALAR", c.idx.length, 34963);
  const ibm = new Float32Array(nJ * 16); for (let j = 0; j < nJ; j++) { ibm[j * 16] = ibm[j * 16 + 5] = ibm[j * 16 + 10] = ibm[j * 16 + 15] = 1; ibm[j * 16 + 12] = -c.joints[j].pos[0]; ibm[j * 16 + 13] = -c.joints[j].pos[1]; ibm[j * 16 + 14] = -c.joints[j].pos[2]; }
  const aIbm = addAcc(ibm, 5126, "MAT4", nJ);
  // ---- অ্যানিমেশন (লুপ: শেষ ফ্রেম = প্রথম ফ্রেম)
  const N = GLB_FRAMES + 1, times = new Float32Array(N), poses: ReturnType<typeof walkPose>[] = []; for (let f = 0; f < N; f++) { times[f] = f / GLB_FRAMES; poses.push(walkPose(f === GLB_FRAMES ? 0 : f / GLB_FRAMES, c.heightM)); }
  const aT = addAcc(times, 5126, "SCALAR", N, undefined, [[0], [times[N - 1]]]);
  const samplers: any[] = [], channels: any[] = [];
  for (let j = 0; j < nJ; j++) { const r = new Float32Array(N * 4); let moves = false;
    for (let f = 0; f < N; f++) { const q = poses[f].q[j]; r.set(q, f * 4); if (Math.abs(q[0]) + Math.abs(q[1]) + Math.abs(q[2]) > 1e-6) moves = true; }
    if (!moves) continue; samplers.push({ input: aT, output: addAcc(r, 5126, "VEC4", N), interpolation: "LINEAR" }); channels.push({ sampler: samplers.length - 1, target: { node: 1 + j, path: "rotation" } }); }
  const tr = new Float32Array(N * 3), hp = c.joints[0].pos; for (let f = 0; f < N; f++) { tr[f * 3] = hp[0] + poses[f].rootT[0]; tr[f * 3 + 1] = hp[1] + poses[f].rootT[1]; tr[f * 3 + 2] = hp[2] + poses[f].rootT[2]; }
  samplers.push({ input: aT, output: addAcc(tr, 5126, "VEC3", N), interpolation: "LINEAR" }); channels.push({ sampler: samplers.length - 1, target: { node: 1, path: "translation" } });
  const imgView = addView(img);
  // ---- JSON
  const nodes: any[] = [{ name: "Character", mesh: 0, skin: 0 }];
  for (let j = 0; j < nJ; j++) { const jt = c.joints[j], pp = jt.parent >= 0 ? c.joints[jt.parent].pos : [0, 0, 0]; const nd: any = { name: jt.name, translation: [jt.pos[0] - pp[0], jt.pos[1] - pp[1], jt.pos[2] - pp[2]] }; const kids: number[] = []; for (let k = 0; k < nJ; k++) if (c.joints[k].parent === j) kids.push(1 + k); if (kids.length) nd.children = kids; nodes.push(nd); }
  const gltf = {
    asset: { version: "2.0", generator: "Bengali Cartoon Studio 3D (procedural, no AI)" },
    scene: 0, scenes: [{ nodes: [0, 1] }], nodes,
    meshes: [{ name: "Body", primitives: [{ attributes: { POSITION: aPos, NORMAL: aNrm, TEXCOORD_0: aUv, JOINTS_0: aJ, WEIGHTS_0: aW }, indices: aIdx, material: 0, mode: 4 }] }],
    skins: [{ name: "Rig", joints: Array.from({ length: nJ }, (_, j) => 1 + j), skeleton: 1, inverseBindMatrices: aIbm }],
    materials: [{ name: "Skin", pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 }, doubleSided: true }],
    textures: [{ source: 0, sampler: 0 }], images: [{ bufferView: imgView, mimeType: "image/png" }], samplers: [{ magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 }],
    ...(c.static ? {} : { animations: [{ name: "Walk", samplers, channels }] }),
    accessors: acc, bufferViews: views, buffers: [{ byteLength: 0 }],
  };
  const total = off; gltf.buffers[0].byteLength = total + ((4 - (total % 4)) % 4);
  let json = new TextEncoder().encode(JSON.stringify(gltf)); const jp = (4 - (json.length % 4)) % 4; if (jp) { const j2 = new Uint8Array(json.length + jp); j2.set(json); j2.fill(0x20, json.length); json = j2; }
  const binLen = gltf.buffers[0].byteLength, len = 12 + 8 + json.length + 8 + binLen, out = new Uint8Array(len), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, len, true);
  dv.setUint32(12, json.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(json, 20);
  const b0 = 20 + json.length; dv.setUint32(b0, binLen, true); dv.setUint32(b0 + 4, 0x004e4942, true);
  let p = b0 + 8; for (const pt of parts) { out.set(pt.data, p); p += pt.data.length; }
  return out;
}
