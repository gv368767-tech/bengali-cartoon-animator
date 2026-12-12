// Windows: যেকোনো ছবি (মূর্তি/বস্তু) → রিলিফ/মাটির 3D। Android-এর একই অফলাইন কোড; Canvas2D-তে z-বাফার সহ সফটওয়্যার রেন্ডার।
// কোনো নেটওয়ার্ক নেই। ঘোরানো: মাউসে টানুন। LOD: টানার সময় দ্রুত মডেল, থামলে হাই-কোয়ালিটি।
import { buildRelief } from "../../src/lib3d/relief";
import { buildGlb } from "../../src/lib3d/glb";
import { project } from "../../src/lib3d/skin3d";
import type { Char3D } from "../../src/lib3d/mesh3d";

const RW = 900, RH = 900;
type Cam = { yaw: number; pitch: number; zoom: number };

/** z-বাফারসহ ত্রিভুজ-রাস্টার; টেক্সচার = মাটির বা আসল রং; আলো = ঘোরানো নর্মাল × স্থির আলো */
export function renderRelief(m: Char3D, cam: Cam, clay: boolean, W = RW, H = RH): ImageData {
  const nV = m.pos.length / 3, sx = new Float32Array(nV), sy = new Float32Array(nV), sz = new Float32Array(nV);
  project(m, m.pos, { yaw: cam.yaw, pitch: cam.pitch, w: W, h: H, zoom: cam.zoom } as any, sx, sy, sz);
  const D = Math.PI / 180, cy = Math.cos(cam.yaw * D), sY = Math.sin(cam.yaw * D), cp = Math.cos(cam.pitch * D), sp = Math.sin(cam.pitch * D);
  const lum = new Float32Array(nV); const L = [-0.35, 0.5, 0.8], ln = Math.hypot(L[0], L[1], L[2]);
  for (let v = 0; v < nV; v++) { const nx = m.nrm[v * 3], ny = m.nrm[v * 3 + 1], nz = m.nrm[v * 3 + 2], x1 = nx * cy + nz * sY, z1 = -nx * sY + nz * cy, y2 = ny * cp - z1 * sp, z2 = ny * sp + z1 * cp; lum[v] = 0.55 + 0.6 * Math.max(0, (x1 * L[0] + y2 * L[1] + z2 * L[2]) / ln); }
  const T = clay && m.texClay ? m.texClay : m.tex, img = new ImageData(W, H), px = img.data, zb = new Float32Array(W * H).fill(-1e30);
  for (let i = 0; i < W * H; i++) { px[i * 4] = 21; px[i * 4 + 1] = 23; px[i * 4 + 2] = 28; px[i * 4 + 3] = 255; }
  const idx = m.idx, uv = m.uv, tw = T.w, th = T.h, tr = T.rgba;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2], ax = sx[a], ay = sy[a], bx = sx[b], by = sy[b], cx = sx[c], cyy = sy[c];
    const area = (bx - ax) * (cyy - ay) - (by - ay) * (cx - ax); if (area >= 0) continue; // পেছনমুখী বাদ (Android-এর নিয়ম: area<0 দৃশ্যমান)
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cyy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cyy)));
    const d = (by - cyy) * (ax - cx) + (cx - bx) * (ay - cyy); if (Math.abs(d) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const l1 = ((by - cyy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cyy)) / d, l2 = ((cyy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cyy)) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
      const z = l1 * sz[a] + l2 * sz[b] + l3 * sz[c], zi = y * W + x; if (z <= zb[zi]) continue; zb[zi] = z;
      const u = l1 * uv[a * 2] + l2 * uv[b * 2] + l3 * uv[c * 2], v = l1 * uv[a * 2 + 1] + l2 * uv[b * 2 + 1] + l3 * uv[c * 2 + 1];
      const ti = ((Math.min(th - 1, Math.max(0, (v * th) | 0)) * tw) + Math.min(tw - 1, Math.max(0, (u * tw) | 0))) * 4, g = (l1 * lum[a] + l2 * lum[b] + l3 * lum[c]) * 1.1, o = zi * 4;
      px[o] = Math.min(255, tr[ti] * g); px[o + 1] = Math.min(255, tr[ti + 1] * g); px[o + 2] = Math.min(255, tr[ti + 2] * g);
    }
  }
  return img;
}

export function initRelief() {
  const NAT = (window as any).native as { save(n: string, f: unknown, d: ArrayBuffer): Promise<string | null> } | undefined;
  const hdr = document.querySelector("header")!, open = document.createElement("button"); open.id = "r3open"; open.textContent = "🗿 ৩D রিলিফ"; hdr.append(open);
  const ov = document.createElement("div"); ov.id = "r3"; ov.style.cssText = "position:fixed;inset:0;background:#15171c;display:none;flex-direction:column;z-index:50";
  ov.innerHTML = `<div style="display:flex;gap:8px;align-items:center;padding:8px 12px;background:#20232b;flex-wrap:wrap"><b style="color:#FDD620">🗿 ছবি → ৩D রিলিফ</b><button id="r3pick" class="pri">ছবি বাছুন (PNG/JPG)</button><button id="r3clay" disabled>🗿 মাটির রং</button><button id="r3spin" disabled>↻ ঘোরান</button><button id="r3png" disabled>PNG সেভ</button><button id="r3glb" disabled>GLB সেভ</button><button id="r3close" style="margin-left:auto">✕ বন্ধ</button><input id="r3file" type="file" accept="image/png,image/jpeg" style="display:none"></div>
  <div id="r3msg" style="padding:6px 12px;color:#9fd;min-height:26px">একটি একরঙা পটভূমির ছবি দিন (মূর্তি, বস্তু)। মাউসে টেনে ঘোরান।</div>
  <div style="flex:1;display:flex;justify-content:center;align-items:center;overflow:hidden"><canvas id="r3cv" width="${RW}" height="${RH}" style="max-height:100%;max-width:100%;aspect-ratio:1;background:#15171c;border-radius:8px;cursor:grab"></canvas></div>`;
  document.body.append(ov);
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T, cv = $<HTMLCanvasElement>("r3cv"), g = cv.getContext("2d")!, msg = (t: string) => { $("r3msg").textContent = t; };
  let lo: Char3D | null = null, hi: Char3D | null = null, clay = true, cam: Cam = { yaw: 0, pitch: 0, zoom: 1 }, spin = false, drag = false, last: [number, number] = [0, 0], idleT: any = 0, raf = 0, name = "relief";
  const enable = (on: boolean) => ["r3clay", "r3spin", "r3png", "r3glb"].forEach((i) => ($<HTMLButtonElement>(i).disabled = !on));
  const draw = (useHi: boolean) => { const m = useHi && hi ? hi : lo; if (!m) return; g.putImageData(renderRelief(m, cam, clay), 0, 0); };
  const later = () => { clearTimeout(idleT); idleT = setTimeout(() => { if (!drag && !spin) draw(true); }, 180); };
  const loop = () => { if (!spin) return; cam.yaw = (cam.yaw + 1.2) % 360; draw(false); raf = requestAnimationFrame(loop); };
  open.onclick = () => { ov.style.display = "flex"; }; $("r3close").onclick = () => { spin = false; cancelAnimationFrame(raf); ov.style.display = "none"; };
  $("r3pick").onclick = () => $<HTMLInputElement>("r3file").click();
  $("r3clay").onclick = () => { clay = !clay; $("r3clay").textContent = clay ? "🗿 মাটির রং" : "🎨 আসল রং"; draw(true); };
  $("r3spin").onclick = () => { spin = !spin; if (spin) loop(); else { cancelAnimationFrame(raf); later(); } };
  cv.onpointerdown = (e) => { drag = true; spin = false; last = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); cv.style.cursor = "grabbing"; };
  cv.onpointermove = (e) => { if (!drag) return; cam.yaw = (cam.yaw + (e.clientX - last[0]) * 0.6) % 360; cam.pitch = Math.max(-60, Math.min(60, cam.pitch + (e.clientY - last[1]) * 0.4)); last = [e.clientX, e.clientY]; draw(false); };
  cv.onpointerup = () => { drag = false; cv.style.cursor = "grab"; later(); };
  cv.onwheel = (e) => { e.preventDefault(); cam.zoom = Math.max(0.5, Math.min(3, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); draw(false); later(); };
  const save = async (n: string, ext: string, data: ArrayBuffer) => { if (!NAT) return msg("সেভ শুধু ইনস্টল-করা অ্যাপে চলে।"); const p = await NAT.save(n, [{ name: ext.toUpperCase(), extensions: [ext] }], data); msg(p ? "সেভ হয়েছে: " + p : "সেভ বাতিল।"); };
  $("r3png").onclick = () => cv.toBlob(async (b) => { if (b) await save(name + ".png", "png", await b.arrayBuffer()); }, "image/png");
  $("r3glb").onclick = async () => { const m = hi ?? lo; if (!m) return; msg("GLB তৈরি হচ্ছে…"); await new Promise((r) => setTimeout(r, 30)); const glb = buildGlb(m, undefined, clay); await save(name + ".glb", "glb", glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer); };
  /** ছবির RGBA থেকে দুই-ধাপে মডেল: দ্রুত, তারপর হাই-কোয়ালিটি (বড় ছবিতে ~৩০ সেকেন্ড পর্যন্ত লাগতে পারে) */
  const build = (rgba: Uint8Array, w: number, h: number): Promise<void> => new Promise((res) => {
    try { lo = buildRelief(rgba, w, h); hi = null; cam = { yaw: 0, pitch: 0, zoom: 1 }; enable(true); draw(false); msg("দ্রুত মডেল তৈরি। হাই-কোয়ালিটি তৈরি হচ্ছে — প্রায় ৩০ সেকেন্ড লাগতে পারে, অ্যাপ কিছুক্ষণ আটকে থাকবে…"); }
    catch (e: any) { lo = null; enable(false); msg("✗ " + String(e?.message ?? e)); return res(); }
    setTimeout(() => { try { hi = buildRelief(rgba, w, h, { maxSide: 1400, maxTris: 150000, smooth: 1 }); draw(true); msg(`✨ হাই-কোয়ালিটি তৈরি: ${hi.stats.tris} ত্রিভুজ। টেনে ঘোরান; থামলে হাই-কোয়ালিটি দেখায়।`); } catch (e: any) { msg("হাই-কোয়ালিটি হয়নি, দ্রুত মডেল আছে: " + String(e?.message ?? e)); } res(); }, 60);
  });
  $<HTMLInputElement>("r3file").onchange = async (ev) => {
    const f = (ev.target as HTMLInputElement).files?.[0]; if (!f) return; name = f.name.replace(/\.[^.]+$/, "") || "relief"; msg("ছবি পড়ছি…");
    try { const bm = await createImageBitmap(f), sc = Math.min(1, 1600 / Math.max(bm.width, bm.height)), w = Math.max(8, Math.round(bm.width * sc)), h = Math.max(8, Math.round(bm.height * sc)), c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d")!; x.drawImage(bm, 0, 0, w, h); const d = x.getImageData(0, 0, w, h); await build(new Uint8Array(d.data.buffer, d.data.byteOffset, d.data.byteLength), w, h); }
    catch (e: any) { msg("✗ ছবি পড়া যায়নি: " + String(e?.message ?? e)); } (ev.target as HTMLInputElement).value = "";
  };
  (window as any).__relief = { build, get lo() { return lo; }, get hi() { return hi; }, renderRelief, show: () => (ov.style.display = "flex") };
}
