// Rig পরীক্ষাগার: একটি PNG থেকে অ্যাপ কীভাবে মাথা/ধড়/হাত/পা আলাদা করল, কোথায় হাড়-জয়েন্ট বসল, আর নাড়ালে কী হয় — সব চোখে দেখার স্ক্রিন।
// ব্যর্থ অংশ লুকানো হয় না: কারণসহ লাল ত্রুটি দেখায়।
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { AlphaType, Canvas, Circle, ColorType, Group, Image as SkImg, Line, Skia, vec } from "@shopify/react-native-skia";
import type { SkImage } from "@shopify/react-native-skia";
import * as DocumentPicker from "expo-document-picker";
import { Shapes } from "../components/StageView";
import { C } from "../lib/theme";
import { atlasImage, onSpriteLoaded, putAtlasImage } from "../art/spriteImages";
import { LABEL_COLORS, PART_LABELS, RigDiag, autoRigDiag, labelOverlay } from "../lib/autoRig";
import { ManualPose, manualPl, rigDraw, rigShapes } from "../art/rigChar";
import type { Rig, RigPart } from "../art/rigChar";
import { splitPersons, transparentFraction } from "../lib/photoSplit";
import type { Pose, Shape } from "../art/shapes";

const BUNDLED = [
  { key: "ub_chele", name: "ছেলে" }, { key: "ub_meye", name: "মেয়ে" }, { key: "ub_dadu", name: "দাদু" },
  { key: "ub_thakuma", name: "ঠাকুমা (৩/৪-কোণ)" }, { key: "ub_boy", name: "বসা ছেলে" }, { key: "ub_man", name: "বসা পুরুষ" },
];
const ACTIONS: [string, string][] = [["walk", "হাঁটা"], ["run", "দৌড়"], ["jump", "লাফ"], ["wave", "হাত নাড়া"], ["clap", "হাততালি"], ["dance", "নাচ"], ["sit", "বসা"], ["sleep", "ঘুম"], ["talk", "কথা"]];
const SHORT: Record<string, string> = { head: "মাথা", base: "ধড়", armUL: "বাঁ-উপর", armFL: "বাঁ-নিচ", armUR: "ডান-উপর", armFR: "ডান-নিচ", legL: "বাঁ পা", legR: "ডান পা" };
const PART_TINT: Record<string, number> = { head: 1, armUL: 2, armFL: 3, armUR: 4, armFR: 5, legL: 6, legR: 7 };
const tint = (id: string) => { const c = LABEL_COLORS[PART_TINT[id] ?? 0]; return PART_TINT[id] ? `rgb(${c[0]},${c[1]},${c[2]})` : "#aab"; };

const mkImage = (px: Uint8Array, w: number, h: number): SkImage | null => Skia.Image.MakeImage({ width: w, height: h, alphaType: AlphaType.Unpremul, colorType: ColorType.RGBA_8888 }, Skia.Data.fromBytes(px), w * 4);
const pixelsOf = (im: SkImage) => im.readPixels(0, 0, { width: im.width(), height: im.height(), colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul }) as Uint8Array | null;

export type Loaded = { px: Uint8Array; w: number; h: number; diag: RigDiag; orig: SkImage; ov: SkImage | null; atlasKey: string | null; note: string };
let ver = 0;

/** ছবি → (ছোট করা, চরিত্রের বাক্সে কাটা) → রিগ-বিশ্লেষণ → পর্দার ছবি */
export function analyse(src: SkImage): Loaded {
  let im = src; const MAXH = 800;
  if (im.height() > MAXH) { const k = MAXH / im.height(), w = Math.max(2, Math.round(im.width() * k)), h = MAXH; const sf = Skia.Surface.MakeOffscreen(w, h); if (!sf) throw new Error("ছবি ছোট করা যায়নি (মেমরি কম)"); const cv = sf.getCanvas(); cv.scale(k, k); cv.drawImage(im, 0, 0); sf.flush(); im = sf.makeImageSnapshot(); }
  const W0 = im.width(), H0 = im.height(), px0 = pixelsOf(im); if (!px0) throw new Error("ছবির পিক্সেল পড়া যায়নি");
  const alpha = new Uint8Array(W0 * H0); for (let i = 0; i < alpha.length; i++) alpha[i] = px0[i * 4 + 3];
  if (transparentFraction(alpha) < 0.02) throw new Error("ছবির ব্যাকগ্রাউন্ড স্বচ্ছ (transparent) নয়। ব্যাকগ্রাউন্ড-ছাড়া PNG ছবি দিন।");
  const boxes = splitPersons(alpha, W0, H0); if (!boxes.length) throw new Error("ছবিতে কোনো চরিত্র পাওয়া যায়নি");
  let b = boxes[0]; for (const q of boxes) if (q.w * q.h > b.w * b.h) b = q;
  const w = b.w, h = b.h, px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) px.set(px0.subarray(((b.y + y) * W0 + b.x) * 4, ((b.y + y) * W0 + b.x + w) * 4), y * w * 4);
  const diag = autoRigDiag(px, w, h), orig = mkImage(px, w, h); if (!orig) throw new Error("ছবি তৈরি করা যায়নি");
  const id = ++ver; let atlasKey: string | null = null;
  if (diag.atlas) { const a = mkImage(diag.atlas, diag.aw, diag.ah); if (a) { atlasKey = "lab:atlas:" + id; putAtlasImage(atlasKey, a); } }
  const ov = diag.labels ? mkImage(labelOverlay(diag.labels, px, w, h), w, h) : null;
  return { px, w, h, diag, orig, ov, atlasKey, note: boxes.length > 1 ? `ছবিতে ${boxes.length}টি চরিত্র পাওয়া গেছে, সবচেয়ে বড়টি পরীক্ষা হচ্ছে` : "" };
}

/** হাড়-জয়েন্টের জায়গা (মূল ছবির পিক্সেলে) */
function skeleton(rig: Rig) {
  const g = (id: string): RigPart | undefined => rig.parts.find((p) => p.id === id);
  const head = g("head"), uL = g("armUL"), fL = g("armFL"), uR = g("armUR"), fR = g("armFR"), lL = g("legL"), lR = g("legR");
  const J: { n: string; x: number; y: number }[] = [], B: [number, number, number, number][] = [];
  if (head) { J.push({ n: "ঘাড়", x: head.pv[0], y: head.pv[1] }); B.push([head.pv[0], head.pv[1], head.x + head.w / 2, head.y]); }
  const arm = (u?: RigPart, f?: RigPart, tag = "") => { if (!u) return; J.push({ n: "কাঁধ" + tag, x: u.pv[0], y: u.pv[1] }); if (head) B.push([head.pv[0], head.pv[1], u.pv[0], u.pv[1]]);
    if (f) { J.push({ n: "কনুই" + tag, x: f.pv[0], y: f.pv[1] }); B.push([u.pv[0], u.pv[1], f.pv[0], f.pv[1]], [f.pv[0], f.pv[1], f.x + f.w / 2, f.y + f.h]); } };
  arm(uL, fL, "-বাঁ"); arm(uR, fR, "-ডান");
  const leg = (l?: RigPart, tag = "") => { if (!l) return; J.push({ n: "কোমর" + tag, x: l.pv[0], y: l.pv[1] }); B.push([l.pv[0], l.pv[1], l.x + l.w / 2, l.y + l.h]); };
  leg(lL, "-বাঁ"); leg(lR, "-ডান");
  if (head && lL && lR) B.push([head.pv[0], head.pv[1], (lL.pv[0] + lR.pv[0]) / 2, (lL.pv[1] + lR.pv[1]) / 2]);
  return { J, B };
}

const Chip = ({ on, label, onPress, color }: { on: boolean; label: string; onPress: () => void; color?: string }) => (
  <TouchableOpacity onPress={onPress} style={[s.chip, on && { backgroundColor: color ?? C.accent, borderColor: color ?? C.accent }]}><Text style={{ color: on ? "#111" : C.text, fontWeight: on ? "800" : "500", fontSize: 13 }}>{label}</Text></TouchableOpacity>);

const Slide = ({ label, v, min, max, on }: { label: string; v: number; min: number; max: number; on: (n: number) => void }) => {
  const [w, setW] = useState(1), pct = (v - min) / (max - min);
  const set = (x: number) => on(Math.round(min + Math.max(0, Math.min(1, x / w)) * (max - min)));
  return (
    <View style={{ marginVertical: 4 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={s.dim}>{label}</Text><Text style={{ color: C.accent, fontWeight: "800", fontSize: 12 }}>{v}°</Text></View>
      <View onLayout={(e) => setW(Math.max(1, e.nativeEvent.layout.width))} style={s.track} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => set(e.nativeEvent.locationX)} onResponderMove={(e) => set(e.nativeEvent.locationX)}>
        <View pointerEvents="none" style={[s.fill, { width: `${pct * 100}%` }]} /><View pointerEvents="none" style={[s.knob, { left: `${pct * 100}%` }]} />
      </View>
    </View>
  );
};

const ZERO = { aL: 0, aR: 0, fL: 0, fR: 0, lL: 0, lR: 0, h: 0 };
// বাঁ-হাত/পায়ের ধনাত্মক কোণ = বাইরে; ডান-এ ঋণাত্মক। স্লাইডারে দু-দিকেই "বাড়লে বাইরে/ওপরে" রাখা হয়েছে
const toManual = (v: typeof ZERO): ManualPose => ({ armUL: v.aL, armUR: -v.aR, armFL: -v.fL, armFR: v.fR, legL: v.lL, legR: -v.lR, head: v.h });

export default function RigLabScreen({ onBack }: { onBack: () => void }) {
  const { width } = useWindowDimensions(), cw = width - 32, half = Math.floor((cw - 8) / 2);
  const [src, setSrc] = useState<string>("ub_chele"), [tick, setTick] = useState(0), [data, setData] = useState<Loaded | null>(null), [err, setErr] = useState("");
  const [showBones, setShowBones] = useState(true), [showTint, setShowTint] = useState(false), [ghost, setGhost] = useState(true);
  const [man, setMan] = useState(ZERO), [act, setAct] = useState<string | null>(null), [phase, setPhase] = useState(0);
  const loadedFor = useRef("");

  useEffect(() => onSpriteLoaded(() => setTick((n) => n + 1)), []);
  useEffect(() => { // বান্ডিল করা চরিত্র: ছবি লোড হলে বিশ্লেষণ
    if (src.startsWith("file:") || src === "picked") return; if (loadedFor.current === src) return;
    const im = atlasImage(src); if (!im) return; loadedFor.current = src;
    try { setData(analyse(im)); setErr(""); setMan(ZERO); setAct(null); } catch (e: any) { setData(null); setErr(String(e?.message ?? e)); }
  }, [src, tick]);
  useEffect(() => { if (!act) return; const id = setInterval(() => setPhase((p) => p + 0.18), 60); return () => clearInterval(id); }, [act]);

  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ["image/png", "image/jpeg", "image/jpg"], copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return;
    try { const d = await Skia.Data.fromURI(r.assets[0].uri), im = Skia.Image.MakeImageFromEncoded(d); if (!im) throw new Error("ছবিটি পড়া যায়নি। PNG বা JPG ছবি দিন।");
      loadedFor.current = "picked"; setSrc("picked"); setData(analyse(im)); setErr(""); setMan(ZERO); setAct(null);
    } catch (e: any) { setData(null); setErr(String(e?.message ?? e)); }
  };

  const rig = data?.diag.rig ?? null, key = data?.atlasKey ?? "";
  const sk = useMemo(() => (rig ? skeleton(rig) : null), [rig]);

  // ---- বাম প্যানেল: মূল ছবি (+ হাড়/রঙ)
  const ph = Math.round(half * 1.45), sc = data ? Math.min(half / data.w, ph / data.h) : 1, ox = data ? (half - data.w * sc) / 2 : 0, oy = data ? (ph - data.h * sc) / 2 : 0;
  // ---- ডান প্যানেল: অংশগুলো আলাদা সরিয়ে (এক্সপ্লোডেড)
  const VW = data ? data.w * 2.1 : 1, sc2 = data ? Math.min(half / VW, ph / (data.h * 1.12)) : 1, ox2 = data ? (half - VW * sc2) / 2 : 0, oy2 = data ? (ph - data.h * 1.12 * sc2) / 2 : 0;
  const exploded: { shapes: Shape[]; labels: { id: string; x: number; y: number }[] } = useMemo(() => {
    const out: Shape[] = [], labels: { id: string; x: number; y: number }[] = []; if (!rig || !data || !key) return { shapes: out, labels };
    const W = data.w, H = data.h, off: Record<string, [number, number]> = { base: [0, 0.06 * H], head: [0, -0.02 * H], armUL: [-0.42 * W, 0.04 * H], armFL: [-0.42 * W, 0.12 * H], armUR: [0.42 * W, 0.04 * H], armFR: [0.42 * W, 0.12 * H], legL: [-0.14 * W, 0.12 * H], legR: [0.14 * W, 0.12 * H] };
    for (const id of ["base", "legL", "legR", "armUL", "armFL", "armUR", "armFR", "head"]) { const q = rig.parts.find((z) => z.id === id); if (!q) continue; const [dx, dy] = off[id] ?? [0, 0], e = dx + W * 0.55, f = dy + H * 0.06;
      out.push({ t: "img", k: key, u: q.u, v: q.v, pw: q.pw, ph: q.ph, x: q.x, y: q.y, w: q.w, h: q.h, e, f, r: 0, s: 1 } as Shape); labels.push({ id, x: e + q.x + q.w / 2, y: f + q.y + q.h / 2 }); }
    return { shapes: out, labels };
  }, [rig, data, key]);

  // ---- লাইভ রিগ
  const lh = Math.min(430, Math.round(cw * 1.25)), HD = lh - 30;
  const pose = { action: act ?? "stand", phase, talk: 0, blink: false, mouth: act === "talk" ? { shape: "A", open: 1 } : null } as unknown as Pose;
  const liveShapes: Shape[] = useMemo(() => (rig && key ? (act ? rigShapes(key, rig, pose, HD) : rigDraw(key, rig, pose, manualPl(toManual(man)), HD)) : []), [rig, key, act, phase, man, HD]); // eslint-disable-line react-hooks/exhaustive-deps
  const gw = data ? (data.w / data.h) * HD : 0;

  const d = data?.diag, okAll = !!d && d.ok;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={s.top}><TouchableOpacity onPress={onBack}><Text style={{ color: C.text, fontSize: 18 }}>← ফিরুন</Text></TouchableOpacity><Text style={{ color: C.text, fontWeight: "800", fontSize: 17 }}>🦴 Rig পরীক্ষা</Text><View style={{ width: 60 }} /></View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }}>
        <Text style={s.h}>১. চরিত্র বাছুন</Text>
        <View style={s.wrap}>
          {BUNDLED.map((b) => <Chip key={b.key} on={src === b.key} label={b.name} onPress={() => { loadedFor.current = ""; setSrc(b.key); }} />)}
          <Chip on={src === "picked"} label="➕ নিজের PNG" onPress={pick} color={C.teal} />
        </View>
        <Text style={s.dim}>স্বচ্ছ-ব্যাকগ্রাউন্ড PNG, সামনে-মুখ করে দাঁড়ানো পুরো-শরীরের চরিত্র সবচেয়ে ভালো কাজ করে। বাঁ/ডান = ছবির বাঁ/ডান দিক।</Text>
        {err ? <View style={[s.card, { borderColor: C.danger }]}><Text style={{ color: C.danger, fontWeight: "800" }}>⚠ ত্রুটি</Text><Text style={{ color: C.text, marginTop: 4 }}>{err}</Text></View> : null}

        {data && d ? <>
          <View style={[s.card, { borderColor: okAll ? C.teal : C.danger }]}>
            <Text style={{ color: okAll ? C.teal : C.danger, fontWeight: "800", fontSize: 15 }}>{okAll ? "✅ সব অংশ শনাক্ত ও রিগ তৈরি" : "❌ রিগ সম্পূর্ণ হয়নি"}</Text>
            {!okAll ? <Text style={{ color: C.dim, marginTop: 2, fontSize: 12 }}>অ্যাপ এই চরিত্রে এই রিগ ব্যবহার করবে না, আগের সরল পুতুল-নড়াচড়ায় থাকবে।</Text> : null}
            {d.errors.map((e, i) => <Text key={"e" + i} style={{ color: C.danger, marginTop: 4, fontSize: 13 }}>• {e}</Text>)}
            {d.notes.map((e, i) => <Text key={"n" + i} style={{ color: C.accent, marginTop: 4, fontSize: 12 }}>ℹ {e}</Text>)}
            {data.note ? <Text style={{ color: C.accent, marginTop: 4, fontSize: 12 }}>ℹ {data.note}</Text> : null}
          </View>

          <Text style={s.h}>২. মূল ছবি ও আলাদা অংশ পাশাপাশি</Text>
          <View style={s.wrap}>
            <Chip on={showBones} label="হাড়-জয়েন্ট" onPress={() => setShowBones(!showBones)} />
            <Chip on={showTint} label="রঙিন অংশ-চিহ্ন" onPress={() => setShowTint(!showTint)} />
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={[s.panel, { width: half, height: ph }]}>
              <Canvas style={{ width: half, height: ph }}>
                <Group transform={[{ translateX: ox }, { translateY: oy }, { scale: sc }]}>
                  <SkImg image={showTint && data.ov ? data.ov : data.orig} x={0} y={0} width={data.w} height={data.h} fit="fill" />
                  {showBones && sk ? <>
                    {sk.B.map((b, i) => <Line key={"b" + i} p1={vec(b[0], b[1])} p2={vec(b[2], b[3])} color="#00e5ff" style="stroke" strokeWidth={Math.max(1.5, 2.5 / sc)} strokeCap="round" />)}
                    {sk.J.map((j, i) => <React.Fragment key={"j" + i}><Circle cx={j.x} cy={j.y} r={Math.max(3, 6 / sc)} color="#ff3d71" /><Circle cx={j.x} cy={j.y} r={Math.max(1.5, 3 / sc)} color="#ffe14d" /></React.Fragment>)}
                  </> : null}
                </Group>
              </Canvas>
              {showBones && sk ? sk.J.map((j, i) => <Text key={"t" + i} pointerEvents="none" style={[s.tag, { left: ox + j.x * sc + 7, top: oy + j.y * sc - 7 }]}>{j.n}</Text>) : null}
              <Text style={s.cap}>মূল ছবি</Text>
            </View>
            <View style={[s.panel, { width: half, height: ph }]}>
              <Canvas style={{ width: half, height: ph }}>
                <Group transform={[{ translateX: ox2 }, { translateY: oy2 }, { scale: sc2 }]}><Shapes shapes={exploded.shapes} p="ex" /></Group>
              </Canvas>
              {exploded.labels.map((l) => <Text key={l.id} pointerEvents="none" style={[s.tag, { left: ox2 + l.x * sc2 - 18, top: oy2 + l.y * sc2 - 7, backgroundColor: tint(l.id) }]}>{SHORT[l.id]}</Text>)}
              <Text style={s.cap}>আলাদা অংশ</Text>
            </View>
          </View>

          <Text style={s.h}>৩. প্রতিটি অংশের কাটআউট ও অবস্থা</Text>
          <View style={s.wrap}>
            {PART_LABELS.map(([id, label]) => {
              const st = d.status.find((z) => z.id === id), q = rig?.parts.find((z) => z.id === id), cwid = Math.floor((cw - 8) / 2), chh = 120, k = q ? Math.min((cwid - 12) / q.w, (chh - 8) / q.h) : 1;
              const col = !st || !st.ok ? C.danger : st.guess ? C.accent : C.teal;
              return (
                <View key={id} style={[s.card, { width: cwid, borderColor: col, padding: 6, marginTop: 0 }]}>
                  <View style={{ height: chh, backgroundColor: "#3a3f4b", borderRadius: 6, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                    {q && key && st?.ok ? <Canvas style={{ width: cwid - 12, height: chh }}><Group transform={[{ translateX: (cwid - 12 - q.w * k) / 2 }, { translateY: (chh - q.h * k) / 2 }, { scale: k }]}><Shapes shapes={[{ t: "img", k: key, u: q.u, v: q.v, pw: q.pw, ph: q.ph, x: 0, y: 0, w: q.w, h: q.h, e: 0, f: 0, r: 0, s: 1 } as Shape]} p={"c" + id} /></Group></Canvas>
                      : <Text style={{ color: C.danger, fontSize: 28 }}>✗</Text>}
                  </View>
                  <Text style={{ color: C.text, fontWeight: "800", fontSize: 12, marginTop: 4 }}>{label}</Text>
                  <Text style={{ color: col, fontSize: 11 }}>{st?.ok ? (st.guess ? "⚠ " : "✓ ") : "✗ "}{st?.reason ?? "শনাক্ত হয়নি"}</Text>
                  {st && st.w ? <Text style={{ color: C.dim, fontSize: 10 }}>{st.w}×{st.h} px · {st.px} পিক্সেল</Text> : null}
                </View>
              );
            })}
          </View>

          {rig ? <>
            <Text style={s.h}>৪. হাত-পা নাড়িয়ে দেখুন</Text>
            <Text style={s.dim}>ঝাপসা ছায়া = মূল ছবি। রঙিন চরিত্র = রিগ নড়ছে। অংশ ঠিকমতো কাটা হলে জোড়ায় ফাঁক বা ছেঁড়া দেখা যাবে না।</Text>
            <View style={s.wrap}>
              <Chip on={!act} label="✋ হাতে নাড়ান" onPress={() => setAct(null)} color={C.teal} />
              {ACTIONS.map(([a, n]) => <Chip key={a} on={act === a} label={n} onPress={() => setAct(a)} />)}
              <Chip on={ghost} label="মূল ছায়া" onPress={() => setGhost(!ghost)} />
            </View>
            <View style={[s.panel, { width: cw, height: lh, marginTop: 6 }]}>
              <Canvas style={{ width: cw, height: lh }}>
                {ghost ? <SkImg image={data.orig} x={cw / 2 - gw / 2} y={lh - 10 - HD} width={gw} height={HD} fit="fill" opacity={0.28} /> : null}
                <Group transform={[{ translateX: cw / 2 }, { translateY: lh - 10 }]}><Shapes shapes={liveShapes} p="live" /></Group>
              </Canvas>
            </View>
            {!act ? <View style={[s.card, { marginTop: 8 }]}>
              <Slide label="বাঁ কাঁধ (হাত ওপরে/বাইরে)" v={man.aL} min={-40} max={170} on={(n) => setMan({ ...man, aL: n })} />
              <Slide label="বাঁ কনুই (ভাঁজ)" v={man.fL} min={0} max={150} on={(n) => setMan({ ...man, fL: n })} />
              <Slide label="ডান কাঁধ (হাত ওপরে/বাইরে)" v={man.aR} min={-40} max={170} on={(n) => setMan({ ...man, aR: n })} />
              <Slide label="ডান কনুই (ভাঁজ)" v={man.fR} min={0} max={150} on={(n) => setMan({ ...man, fR: n })} />
              <Slide label="বাঁ পা (বাইরে)" v={man.lL} min={-25} max={45} on={(n) => setMan({ ...man, lL: n })} />
              <Slide label="ডান পা (বাইরে)" v={man.lR} min={-25} max={45} on={(n) => setMan({ ...man, lR: n })} />
              <Slide label="মাথা (কাত)" v={man.h} min={-30} max={30} on={(n) => setMan({ ...man, h: n })} />
              <View style={[s.wrap, { marginTop: 6 }]}>
                <Chip on={false} label="↺ রিসেট" onPress={() => setMan(ZERO)} />
                <Chip on={false} label="দু-হাত তোলো" onPress={() => setMan({ ...ZERO, aL: 150, aR: 150 })} />
                <Chip on={false} label="নমস্কার" onPress={() => setMan({ ...ZERO, aL: -10, aR: -10, fL: 120, fR: 120 })} />
                <Chip on={false} label="পা ফাঁক" onPress={() => setMan({ ...ZERO, lL: 25, lR: 25 })} />
              </View>
            </View> : null}
            <Text style={[s.dim, { marginTop: 8 }]}>সীমাবদ্ধতা: চোখ-পলক এখনও নড়ে না; ঝুলে-থাকা বেণী/গামছা ধড়ের সঙ্গে স্থির থাকে।</Text>
          </> : <Text style={[s.dim, { marginTop: 12 }]}>অংশ কাটা যায়নি, তাই হাত-পা নাড়ানোর পর্দা দেখানো হচ্ছে না। কারণ ওপরের লাল ত্রুটিতে আছে।</Text>}
        </> : (!err ? <Text style={s.dim}>ছবি লোড হচ্ছে…</Text> : null)}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 40, paddingBottom: 10, backgroundColor: C.panel },
  h: { color: C.text, fontWeight: "800", fontSize: 15, marginTop: 18, marginBottom: 6 },
  dim: { color: C.dim, fontSize: 12, lineHeight: 17 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 16, backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line },
  card: { backgroundColor: C.panel, borderRadius: 10, borderWidth: 1.5, borderColor: C.line, padding: 12, marginTop: 10 },
  panel: { backgroundColor: "#262a33", borderRadius: 10, overflow: "hidden", borderWidth: 1, borderColor: C.line },
  cap: { position: "absolute", left: 6, bottom: 4, color: C.dim, fontSize: 11, fontWeight: "700" },
  tag: { position: "absolute", color: "#111", backgroundColor: "#ffe14d", fontSize: 9, fontWeight: "800", paddingHorizontal: 3, borderRadius: 3, overflow: "hidden" },
  track: { height: 26, justifyContent: "center", backgroundColor: C.panel2, borderRadius: 13, marginTop: 2, overflow: "hidden" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: "#1fb6a666" },
  knob: { position: "absolute", top: 3, width: 20, height: 20, marginLeft: -10, borderRadius: 10, backgroundColor: C.accent },
});
