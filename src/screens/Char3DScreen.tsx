// PNG → 3D (প্রোসিডুরাল, AI ছাড়া, অফলাইন): মেশ + হাড় + হাঁটা, ঘোরানো, ধূসর/রঙিন, GLB এক্সপোর্ট।
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, PanResponder, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { AlphaType, Canvas, Circle, ColorType, ImageShader, Line, Skia, Vertices, vec } from "@shopify/react-native-skia";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { C } from "../lib/theme";
import { atlasImage, onSpriteLoaded } from "../art/spriteImages";
import { analyse } from "./RigLabScreen";
import { buildChar3D } from "../lib3d/mesh3d";
import type { Char3D } from "../lib3d/mesh3d";
import { WALK_PERIOD, drawList, litColors, project, skinMatrices, skinMesh, standPose, walkPose, runPose, chunkMesh } from "../lib3d/skin3d";
import { buildRelief } from "../lib3d/relief";
import { buildGlb } from "../lib3d/glb";

const BUNDLED = [{ key: "ub_chele", name: "ছেলে" }, { key: "ub_meye", name: "মেয়ে" }, { key: "ub_dadu", name: "দাদু" }];
const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function toBase64(b: Uint8Array): string { let o = ""; for (let i = 0; i < b.length; i += 3) { const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0); o += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < b.length ? B64[n & 63] : "="); } return o; }

/** শুধু সামনের ১৮০°: কোণ -৯০..+৯০ */
const halfYaw = (y: number) => { const n = ((((y + 180) % 360) + 360) % 360) - 180; return Math.max(-90, Math.min(90, n)); };
const Chip = ({ on, label, onPress, color }: { on: boolean; label: string; onPress: () => void; color?: string }) => (
  <TouchableOpacity onPress={onPress} style={[s.chip, on && { backgroundColor: color ?? C.accent, borderColor: color ?? C.accent }]}><Text style={{ color: on ? "#111" : C.text, fontWeight: on ? "800" : "500", fontSize: 13 }}>{label}</Text></TouchableOpacity>
);

export default function Char3DScreen({ onBack }: { onBack: () => void }) {
  const { width } = useWindowDimensions(), cw = width - 32, ch = Math.min(480, Math.round(cw * 1.3));
  const [src, setSrc] = useState("ub_chele"), [tick, setTick] = useState(0), [model, setModel] = useState<Char3D | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const [yaw, setYaw] = useState(0), [pitch, setPitch] = useState(0), [spin, setSpin] = useState(false), [gray, setGray] = useState(false), [walk, setWalk] = useState(false), [run, setRun] = useState(false), [bones, setBones] = useState(false), [useTex, setUseTex] = useState(true), [clay, setClay] = useState(true), [hi, setHi] = useState<Char3D | null>(null), [moving, setMoving] = useState(false), [hiBusy, setHiBusy] = useState(false), [t, setT] = useState(0);
  const isStatic = useRef(false), phase = useRef(0), loadedFor = useRef(""), dragRef = useRef({ yaw: 0, pitch: 0 });
  useEffect(() => { dragRef.current = { yaw, pitch }; }, [yaw, pitch]);
  useEffect(() => { isStatic.current = !!model?.static; if (model?.static) setYaw((y) => halfYaw(y)); }, [model]);
  useEffect(() => onSpriteLoaded(() => setTick((n) => n + 1)), []);

  const make = (im: any) => {
    setHi(null); setBusy(true); setErr(""); setMsg("");
    setTimeout(() => { // UI আগে আঁকা হোক, তারপর ভারী কাজ
      try { const L = analyse(im); if (L.h / L.w < 1.6) throw new Error(`এই ছবি পুরো-শরীরের দাঁড়ানো চরিত্র নয় (মাপ ${L.w}×${L.h})। মুখের ক্লোজআপ, ছবি বা বসা/আড়াআড়ি ছবিতে 3D হবে না। সামনে-মুখ করে দাঁড়ানো, স্বচ্ছ-ব্যাকগ্রাউন্ড, মাথা থেকে পা পর্যন্ত PNG দিন।`); if (!L.diag.ok) throw new Error("রিগ ব্যর্থ, তাই 3D হয়নি: " + (L.diag.errors[0] ?? "অংশ চেনা যায়নি")); const t0 = Date.now(); const m = buildChar3D(L.px, L.w, L.h, L.diag); setModel(m); setMsg(`${m.stats.verts} ভার্টেক্স, ${m.stats.tris} ত্রিভুজ, ${Date.now() - t0} মি.সে.`); setYaw(0); setPitch(0); }
      catch (e: any) { setModel(null); setErr(String(e?.message ?? e)); } setBusy(false); }, 30);
  };
  useEffect(() => { if (src === "picked" || src === "relief" || loadedFor.current === src) return; const im = atlasImage(src); if (!im) return; loadedFor.current = src; make(im); }, [src, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const makeRel = (im: any) => {
    setBusy(true); setErr(""); setMsg("");
    setTimeout(() => { try { const w = im.width(), h = im.height(), px = im.readPixels(0, 0, { width: w, height: h, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul }); if (!px) throw new Error("ছবির পিক্সেল পড়া যায়নি।");
      const rgba = new Uint8Array(px.buffer, px.byteOffset, px.byteLength).slice(), m = buildRelief(rgba, w, h, { half: true }); setHi(null); setModel(m); setClay(true); setWalk(false); setRun(false); setBones(false); setMsg("দ্রুত মডেল তৈরি। এবার হাই-কোয়ালিটি মডেল তৈরি হচ্ছে — প্রায় ৩০ সেকেন্ড লাগতে পারে, অপেক্ষা করুন…"); setHiBusy(true);
      setTimeout(() => { try { const h2 = buildRelief(rgba, w, h, { maxSide: 1400, maxTris: 240000, smooth: 1, half: true }); setHi(h2); setMsg(`✨ হাই-কোয়ালিটি তৈরি: ${h2.stats.verts} ভার্টেক্স, ${h2.stats.tris} ত্রিভুজ। ঘোরানোর সময় দ্রুত মডেল, থামলে হাই-কোয়ালিটি দেখায়।`); } catch (e2: any) { setMsg("হাই-কোয়ালিটি হয়নি, দ্রুত মডেল আছে: " + String(e2?.message ?? e2)); } setHiBusy(false); }, 60); }
      catch (e: any) { setModel(null); setErr(String(e?.message ?? e)); } setBusy(false); }, 30);
  };
  const pickRel = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ["image/png", "image/jpeg", "image/jpg"], copyToCacheDirectory: true }); if (r.canceled || !r.assets?.[0]) return;
    try { const d = await Skia.Data.fromURI(r.assets[0].uri), im = Skia.Image.MakeImageFromEncoded(d); if (!im) throw new Error("ছবিটি পড়া যায়নি। PNG বা JPG দিন।"); loadedFor.current = "picked"; setSrc("relief"); makeRel(im); } catch (e: any) { setErr(String(e?.message ?? e)); }
  };
  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ["image/png", "image/jpeg", "image/jpg"], copyToCacheDirectory: true }); if (r.canceled || !r.assets?.[0]) return;
    try { const d = await Skia.Data.fromURI(r.assets[0].uri), im = Skia.Image.MakeImageFromEncoded(d); if (!im) throw new Error("ছবিটি পড়া যায়নি। PNG বা JPG দিন।"); loadedFor.current = "picked"; setSrc("picked"); make(im); } catch (e: any) { setErr(String(e?.message ?? e)); }
  };
  useEffect(() => { if (!walk && !run && !spin) return; const id = setInterval(() => { if (walk || run) setT((x) => (x + (run ? 0.1 : 0.07)) % WALK_PERIOD); if (spin) { if (isStatic.current) { phase.current += 0.14; setYaw(80 * Math.sin(phase.current)); } else setYaw((y) => (y + 6) % 360); } }, 80); return () => clearInterval(id); }, [walk, run, spin]);

  // সরল টান: শেষ অবস্থান মনে রেখে ঘোরানো
  const last = useRef({ x: 0, y: 0 });
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: () => setMoving(false), onPanResponderTerminate: () => setMoving(false),
    onPanResponderGrant: (e) => { setMoving(true); last.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; setSpin(false); },
    onPanResponderMove: (e) => { const dx = e.nativeEvent.pageX - last.current.x, dy = e.nativeEvent.pageY - last.current.y; last.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; setYaw((y) => (isStatic.current ? halfYaw(y - dx * 0.7) : (((y - dx * 0.7) % 360) + 360) % 360)); setPitch((p) => Math.max(-40, Math.min(40, p + dy * 0.3))); },
  }), []);

  const cur = model && model.static && hi && !moving && !spin ? hi : model;
  const texImg = useMemo(() => { if (!cur) return null; try { const t = cur.static && clay && cur.texClay ? cur.texClay : cur.tex; return Skia.Image.MakeImage({ width: t.w, height: t.h, alphaType: AlphaType.Unpremul, colorType: ColorType.RGBA_8888 }, Skia.Data.fromBytes(t.rgba), t.w * 4); } catch { return null; } }, [cur, clay]);
  const texMode = useTex && !gray && !!texImg;
  const frame = useMemo(() => {
    if (!cur) return null; const m = cur, nV = m.pos.length / 3, P = new Float32Array(nV * 3), N = new Float32Array(nV * 3), sx = new Float32Array(nV), sy = new Float32Array(nV), sz = new Float32Array(nV);
    const pose = m.static ? standPose() : run ? runPose(t, m.heightM) : walk ? walkPose(t, m.heightM) : standPose(), { skin, world } = skinMatrices(m, pose); skinMesh(m, skin, P, N); project(m, P, { yaw, pitch, w: cw, h: ch }, sx, sy, sz);
    const tm = useTex && !gray; const col = litColors(m, N, gray || tm), dl = drawList(m, sx, sy, sz); const texPts = tm ? new Array(nV) : null; if (texPts) for (let v = 0; v < nV; v++) texPts[v] = vec(m.uv[v * 2] * m.tex.w, m.uv[v * 2 + 1] * m.tex.h);
    const verts = new Array(nV), colors = new Array(nV); for (let v = 0; v < nV; v++) { verts[v] = vec(sx[v], sy[v]); const g = tm ? Math.min(255, Math.round(col[v * 3] * 1.27)) : 0; colors[v] = tm ? "#" + HEX[g] + HEX[g] + HEX[g] : "#" + HEX[col[v * 3]] + HEX[col[v * 3 + 1]] + HEX[col[v * 3 + 2]]; }
    // Skia Vertices-এর ইনডেক্স ১৬-বিট (সর্বোচ্চ ৬৫৫৩৫ ভার্টেক্স)। বেশি হলে ক্রম ঠিক রেখে ছোট ছোট খণ্ডে ভাগ করা — নইলে মডেল ফাঁকা দেখায়।
    type Chunk = { verts: any[]; colors: string[]; idx: number[]; texPts: any[] | null };
    const chunks: Chunk[] = [];
    if (nV <= 60000) chunks.push({ verts, colors, idx: Array.from(dl.idx.subarray(0, dl.n)), texPts });
    else for (const c of chunkMesh(dl.idx, dl.n, nV)) chunks.push({ verts: c.used.map((g) => verts[g]), colors: c.used.map((g) => colors[g]), idx: c.idx, texPts: texPts ? c.used.map((g) => texPts[g]) : null });
    let jp: { x: number; y: number }[] = []; if (bones) { const J = new Float32Array(m.joints.length * 3), jx = new Float32Array(m.joints.length), jy = new Float32Array(m.joints.length), jz = new Float32Array(m.joints.length); m.joints.forEach((_, j) => { J[j * 3] = world[j][12]; J[j * 3 + 1] = world[j][13]; J[j * 3 + 2] = world[j][14]; }); project(m, J, { yaw, pitch, w: cw, h: ch }, jx, jy, jz); jp = m.joints.map((_, j) => ({ x: jx[j], y: jy[j] })); }
    return { chunks, jp };
  }, [cur, yaw, pitch, gray, walk, run, t, bones, cw, ch, useTex, texImg]);

  const exportGlb = () => Alert.alert("GLB এক্সপোর্ট", "3D মডেলের GLB ফাইল তৈরি করে শেয়ার-মেনু খুলব। শুধু আপনি বাছা অ্যাপে যাবে। এগোব?", [{ text: "না", style: "cancel" }, { text: "হ্যাঁ", onPress: async () => {
    const em = hi ?? model; if (!em) return; try { setMsg("GLB তৈরি হচ্ছে…"); const glb = buildGlb(em, undefined, clay), uri = (FileSystem.cacheDirectory ?? "") + "character3d.glb"; await FileSystem.writeAsStringAsync(uri, toBase64(glb), { encoding: FileSystem.EncodingType.Base64 });
      setMsg(`GLB তৈরি: ${(glb.length / 1048576).toFixed(1)} MB`); if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "model/gltf-binary", dialogTitle: "3D চরিত্র (GLB)" }); else setMsg("শেয়ার-মেনু পাওয়া যায়নি, ফাইল: " + uri);
    } catch (e: any) { setMsg("GLB ব্যর্থ: " + String(e?.message ?? e)); } } }]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={s.top}><TouchableOpacity onPress={onBack}><Text style={{ color: C.text, fontSize: 18 }}>← ফিরুন</Text></TouchableOpacity><Text style={{ color: C.text, fontWeight: "800", fontSize: 17 }}>🧊 PNG → 3D</Text><View style={{ width: 60 }} /></View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} scrollEnabled={true}>
        <View style={s.wrap}>{BUNDLED.map((b) => <Chip key={b.key} on={src === b.key} label={b.name} onPress={() => { loadedFor.current = ""; setSrc(b.key); setTick((n) => n + 1); }} />)}<Chip on={src === "picked"} label="➕ নিজের PNG (চরিত্র)" onPress={pick} color={C.teal} /><Chip on={src === "relief"} label="🗿 নিজের ছবি (মূর্তি/বস্তু 3D)" onPress={pickRel} color={C.accent} /></View>
        {busy ? <Text style={s.dim}>3D মেশ তৈরি হচ্ছে…</Text> : null}
        {hiBusy ? <Text style={[s.dim, { color: C.accent }]}>⏳ হাই-কোয়ালিটি মেশ তৈরি হচ্ছে (প্রায় ৩০ সেকেন্ড) — অ্যাপ কিছুক্ষণ আটকে থাকতে পারে, বন্ধ করবেন না…</Text> : null}
        {err ? <View style={s.err}><Text style={{ color: "#ff8a8a", fontWeight: "700" }}>✗ 3D তৈরি হয়নি</Text><Text style={{ color: "#ffb3b3", marginTop: 4 }}>{err}</Text></View> : null}
        <View style={{ width: cw, height: ch, borderRadius: 12, overflow: "hidden", backgroundColor: "#1c2030", marginTop: 8 }} {...responder.panHandlers}>
          {frame ? <Canvas style={{ width: cw, height: ch }}>
            {frame.chunks.map((ch2, ci) => (texMode && ch2.texPts && texImg
              ? <Vertices key={"v" + ci} vertices={ch2.verts} textures={ch2.texPts} colors={ch2.colors} indices={ch2.idx} blendMode="modulate"><ImageShader image={texImg} fit="fill" x={0} y={0} width={cur!.tex.w} height={cur!.tex.h} /></Vertices>
              : <Vertices key={"v" + ci} vertices={ch2.verts} colors={ch2.colors} indices={ch2.idx} />))}
            {bones && frame.jp.length ? <>{model!.joints.map((j, i) => (j.parent >= 0 ? <Line key={"l" + i} p1={vec(frame.jp[j.parent].x, frame.jp[j.parent].y)} p2={vec(frame.jp[i].x, frame.jp[i].y)} color="#00e5ff" strokeWidth={2} /> : null))}
              {frame.jp.map((p, i) => <Circle key={"c" + i} cx={p.x} cy={p.y} r={4} color="#ffd54a" />)}</> : null}
          </Canvas> : <Text style={[s.dim, { padding: 20 }]}>{busy ? "" : "চরিত্র বাছুন"}</Text>}
        </View>
        <Text style={s.dim}>{cur?.static ? "আঙুল টেনে ঘোরান (সামনের ১৮০°: ডানে-বাঁয়ে ৯০°, ওপর-নিচ সীমিত)।" : "আঙুল টেনে ঘোরান (৩৬০°, ওপর-নিচ সীমিত)।"} {msg}</Text>
        <View style={s.wrap}>
          <Chip on={false} label="সামনে" onPress={() => { setSpin(false); setYaw(0); setPitch(0); }} /><Chip on={false} label="পাশ" onPress={() => { setSpin(false); setYaw(90); setPitch(0); }} />
          {cur?.static ? <Chip on={false} label="◀ বাঁ ৬০°" onPress={() => { setSpin(false); setYaw(-60); setPitch(0); }} /> : <Chip on={false} label="পিছন" onPress={() => { setSpin(false); setYaw(180); setPitch(0); }} />}<Chip on={false} label="৪৫°" onPress={() => { setSpin(false); setYaw(45); setPitch(0); }} />
          <Chip on={spin} label="🔄 ঘুরুক" onPress={() => setSpin((v) => !v)} />
        </View>
        <View style={s.wrap}>
          <Chip on={!gray} label="🎨 রঙিন" onPress={() => setGray(false)} /><Chip on={gray} label="⬜ ধূসর মডেল" onPress={() => setGray(true)} /><Chip on={useTex} label="🖼 টেক্সচার" onPress={() => setUseTex((v) => !v)} />{model?.static ? <Chip on={clay} label="🗿 মাটির রং" onPress={() => setClay((v) => !v)} color={C.teal} /> : null}
          <Chip on={walk} label="🚶 হাঁটা" onPress={() => { setWalk((v) => !v); setRun(false); }} color={C.teal} /><Chip on={run} label="🏃 দৌড়" onPress={() => { setRun((v) => !v); setWalk(false); }} color={C.teal} /><Chip on={bones} label="🦴 হাড়-জয়েন্ট" onPress={() => setBones((v) => !v)} />
        </View>
        <TouchableOpacity disabled={!model} onPress={exportGlb} style={[s.btn, !model && { opacity: 0.4 }]}><Text style={{ color: "#111", fontWeight: "800" }}>📦 GLB এক্সপোর্ট (Blender ইত্যাদিতে খোলে)</Text></TouchableOpacity>
        <View style={s.note}><Text style={s.dim}>কিছু দেখা না গেলে বা কালো এলে "🖼 টেক্সচার" বন্ধ করুন। সত্য: এটি আসল 3D মেশ (ভার্টেক্স, ত্রিভুজ), ১৬-জয়েন্ট কঙ্কাল ও স্কিনিং, কোনো AI নয়। ছবিতে যা দেখা যায় না সেই পিছন-পাশ অনুমানে বানানো (হাল্কা ঝাপসা রং)। আলো মডেলে বসানো, তাই ঘোরালে আলো সঙ্গে ঘোরে। ঘন-ঘন ঘোরালে ধীর লাগতে পারে। পাশের মুখে রঙের টানা দাগ থাকতে পারে। GLB-তে এখনও শুধু হাঁটার অ্যানিমেশন যায় (দৌড় শুধু পর্দায়)। IK, লাফ/নাচ/বসা, লিপ-সিঙ্ক, পলক ও টাইমলাইন এখনও নেই। ফোনে এখনও পরীক্ষা হয়নি।</Text></View>
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingTop: 44, paddingBottom: 10, backgroundColor: C.panel }, dim: { color: C.dim, fontSize: 12, marginVertical: 6 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 8 }, chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel },
  err: { backgroundColor: "#3a1418", borderRadius: 10, padding: 12, marginVertical: 8, borderWidth: 1, borderColor: "#ff6b6b" }, btn: { backgroundColor: C.accent, padding: 13, borderRadius: 12, alignItems: "center", marginTop: 8 }, note: { backgroundColor: C.panel, borderRadius: 10, padding: 12, marginTop: 12 },
});
