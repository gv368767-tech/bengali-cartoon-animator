// AI Hand Drawing Video Maker: ছবি বাছুন → অ্যাপ নিজে রেখা বের করে → হাত+কলম (বা অটো) আঁকার ভিডিও → MP4
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Canvas, Group } from "@shopify/react-native-skia";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import { Shapes } from "../components/StageView";
import { C } from "../lib/theme";
import { DEFAULTS, DrawSettings, Extracted, Plan, STAGE_W, buildPlan, extractStrokes, frameShapes, paperShapes } from "../lib/handDraw";
import { DrawImage, cleanDrawImage, loadDrawImage } from "../lib/drawImage";
import { exportDrawing } from "../lib/drawExport";
import { exportAvailable, saveToGallery } from "../lib/exporter";

const Chip = ({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} style={[s.chip, on && s.chipOn]}><Text style={{ color: on ? "#111" : C.text, fontWeight: on ? "800" : "500" }}>{label}</Text></TouchableOpacity>);

export default function HandDrawScreen({ onBack }: { onBack: () => void }) {
  const { width } = useWindowDimensions(), cw = width - 32;
  const [img, setImg] = useState<DrawImage | null>(null), [ex, setEx] = useState<Extracted | null>(null), [busy, setBusy] = useState(false);
  const [st, setSt] = useState<DrawSettings>(DEFAULTS), [detail, setDetail] = useState(0.7);
  const [t, setT] = useState(0), [playing, setPlaying] = useState(false);
  const [music, setMusic] = useState<{ uri: string; name: string } | null>(null), [mvol, setMvol] = useState(0.5);
  const [q, setQ] = useState<720 | 1080>(1080), [pct, setPct] = useState(0), [msg, setMsg] = useState(""), [expBusy, setExpBusy] = useState(false), [done, setDone] = useState<string | null>(null);
  const cancel = useRef(false), clock = useRef({ last: 0, t: 0 });
  const set = <K extends keyof DrawSettings>(k: K, v: DrawSettings[K]) => { setSt((x) => ({ ...x, [k]: v })); setDone(null); };

  const plan: Plan | null = useMemo(() => (ex ? buildPlan(ex, st) : null), [ex, st]);
  const paper = useMemo(() => paperShapes(st.bg), [st.bg]);
  const view = img ? (st.style === "bw" && img.bw ? img.bw : st.style === "anime" && img.an ? img.an : img) : null; // সাদা-কালো মোডে পেন্সিল-স্কেচ কপি দেখানো/আঁকা হয়
  const shapes = useMemo(() => (plan && view ? [...paper, ...frameShapes(plan, t, { st, imgKey: view.key, imgW: view.w, imgH: view.h })] : paper), [plan, view, t, st, paper]);

  useEffect(() => { // চালানো: সত্যিকারের ঘড়ি ধরে (ফ্রেম ফেলে দিলেও গতি ঠিক থাকে)
    if (!playing || !plan) return; clock.current.last = Date.now();
    const id = setInterval(() => { const n = Date.now(), nt = clock.current.t + (n - clock.current.last) / 1000; clock.current.last = n; if (nt >= st.seconds) { clock.current.t = st.seconds; setT(st.seconds); setPlaying(false); } else { clock.current.t = nt; setT(nt); } }, 40);
    return () => clearInterval(id);
  }, [playing, plan, st.seconds]);
  const restart = () => { clock.current.t = 0; setT(0); setPlaying(true); };

  const analyze = (im: DrawImage, d: number) => { const e = extractStrokes(im.rgba, im.rw, im.rh, { maxSide: 420, detail: Math.min(d, 1), fine: d > 1 }); if (e.strokes.length < 3) throw new Error("ছবিতে আঁকার মতো যথেষ্ট রেখা পাওয়া যায়নি। স্পষ্ট ছবি দিন।"); setEx(e); };
  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ["image/png", "image/jpeg", "image/jpg"], copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return;
    setBusy(true); setPlaying(false); setDone(null);
    try { if (img) cleanDrawImage(img.id); const im = await loadDrawImage(r.assets[0].uri); setImg(im); await new Promise((res) => setTimeout(res, 30)); analyze(im, detail); clock.current.t = 0; setT(0); setPlaying(true); }
    catch (e: any) { Alert.alert("ছবি নেওয়া যায়নি", String(e?.message ?? e)); } finally { setBusy(false); }
  };
  const redetect = (d: number) => { setDetail(d); if (!img) return; setBusy(true); setTimeout(() => { try { analyze(img, d); clock.current.t = 0; setT(0); setPlaying(true); setDone(null); } catch (e: any) { Alert.alert("ত্রুটি", String(e?.message ?? e)); } setBusy(false); }, 30); };
  const pickMusic = async () => { const r = await DocumentPicker.getDocumentAsync({ type: "audio/*", copyToCacheDirectory: true }); if (!r.canceled && r.assets?.[0]) { setMusic({ uri: r.assets[0].uri, name: r.assets[0].name }); setDone(null); } };
  const exportIt = async () => {
    if (!plan || !img) return; setExpBusy(true); setPlaying(false); setPct(0); setDone(null); cancel.current = false;
    try { const p = await exportDrawing(plan, st, view ?? img, q, music ? { uri: music.uri, vol: mvol } : null, (f, m) => { setPct(f); setMsg(m); }, () => cancel.current); setDone(p); Alert.alert("ভিডিও তৈরি", "নিচের \"গ্যালারিতে সেভ\" চাপুন।"); }
    catch (e: any) { Alert.alert(cancel.current ? "বাতিল" : "এক্সপোর্ট হয়নি", String(e?.message ?? e)); } finally { setExpBusy(false); }
  };
  const save = async () => { try { const n = await saveToGallery(done!); Alert.alert("সেভ হয়েছে", n); } catch (e: any) { Alert.alert("ত্রুটি", String(e?.message ?? e)); } };
  const share = async () => { try { if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(done!, { mimeType: "video/mp4" }); } catch (e: any) { Alert.alert("ত্রুটি", String(e?.message ?? e)); } };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: 44 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16 }}>
        <TouchableOpacity onPress={onBack}><Text style={{ color: C.text, fontSize: 16 }}>← ফিরুন</Text></TouchableOpacity>
        <Text style={[s.h, { marginLeft: 14, marginTop: 0 }]}>✍️ হাতে আঁকা ভিডিও</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }}>
        <TouchableOpacity onPress={pick} style={s.big} disabled={busy || expBusy}><Text style={{ color: "#111", fontWeight: "800" }}>🖼️ {img ? "অন্য ছবি বাছুন" : "গ্যালারি থেকে ছবি বাছুন (PNG / JPG / JPEG)"}</Text></TouchableOpacity>
        {busy ? <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}><ActivityIndicator color={C.accent} /><Text style={{ color: C.dim, marginLeft: 8 }}>ছবি বিশ্লেষণ হচ্ছে (রেখা বের করা হচ্ছে)…</Text></View> : null}

        <View style={{ marginTop: 14, borderRadius: 10, overflow: "hidden", width: cw, height: cw * 9 / 16, backgroundColor: "#fff" }}>
          <Canvas style={{ width: cw, height: cw * 9 / 16 }} opaque><Group transform={[{ scale: cw / STAGE_W }]}><Shapes shapes={shapes} p="hd" /></Group></Canvas>
        </View>
        {plan ? <>
          <View style={{ flexDirection: "row", marginTop: 10 }}>
            <TouchableOpacity onPress={() => (playing ? setPlaying(false) : t >= st.seconds ? restart() : setPlaying(true))} style={s.btn}><Text style={s.btnT}>{playing ? "⏸ থামান" : t >= st.seconds ? "↻ আবার" : "▶ চালান"}</Text></TouchableOpacity>
            <TouchableOpacity onPress={restart} style={[s.btn, { marginLeft: 8, backgroundColor: C.panel2 }]}><Text style={{ color: C.text, fontWeight: "700" }}>⏮ শুরু থেকে</Text></TouchableOpacity>
            <Text style={{ color: C.dim, alignSelf: "center", marginLeft: 12 }}>{t.toFixed(1)} / {st.seconds}s</Text>
          </View>
          <Text style={{ color: C.dim, marginTop: 6, fontSize: 12 }}>অ্যাপ ছবি থেকে {plan.strokes.length}টি রেখা বের করেছে (আগে {Math.min(plan.strokes.length, ex!.outlineCount)}টি বাইরের আউটলাইন, পরে ভেতরের ডিটেইলস)। আগে রেখা আঁকা হয়, তারপর কলম এলাকা ধরে (বড় অংশ আগে, পেছনের জমি শেষে) মূল রঙ ভরে, শেষে পুরো ছবি অপরিবর্তিত দেখা যায়।</Text>
        </> : <Text style={{ color: C.dim, marginTop: 10 }}>একটি ছবি বাছুন — ঠাকুর, মানুষ বা কার্টুন যেকোনো ছবি। সাদা/পরিষ্কার ব্যাকগ্রাউন্ডের ছবিতে সবচেয়ে ভালো হয়।</Text>}

        <Text style={s.h}>ছবির ধরন</Text>
        <View style={s.row}>
          <Chip on={st.style === "color"} label="🎨 রঙিন (রেখা + রঙ ভরা)" onPress={() => set("style", "color")} />
          <Chip on={st.style === "bw"} label="✏️ সাদা-কালো পেন্সিল" onPress={() => { set("style", "bw"); set("ink", "black"); }} />
          <Chip on={st.style === "anime"} label="🎌 জাপানি অ্যানিমে ধাঁচ" onPress={() => set("style", "anime")} />
        </View>
        {st.style === "anime" ? <Text style={{ color: img && !img.an ? C.danger : C.dim, fontSize: 12 }}>{img && !img.an ? "এই ছবির অ্যানিমে-ধাঁচের কপি বানানো যায়নি, তাই রঙিনই দেখানো হচ্ছে।" : "ছবির রং সমতল ধাপে ভাগ করে (সেল-শেডিং) গাঢ় রেখা-সহ আঁকা হয় — জাপানি অ্যানিমের মতো। এটা ছবি-ফিল্টার, এআই নয়; আসল অ্যানিমে-মান ছবির ওপর নির্ভর করে।"}</Text> : null}
        {st.style === "bw" ? <Text style={{ color: img && !img.bw ? C.danger : C.dim, fontSize: 12 }}>{img && !img.bw ? "এই ছবির পেন্সিল-স্কেচ বানানো যায়নি, তাই রঙিনই দেখানো হচ্ছে।" : "অ্যাপ আগে কালো রেখা আঁকবে, তারপর পেন্সিলের ছায়া-শেডিং ধীরে ধীরে ফুটবে। এটা ছবি-ফিল্টার (AI নয়), আসল শিল্পীর শেডিংয়ের সমান নয়।"}</Text> : null}
        <Text style={s.h}>মোড</Text>
        <View style={s.row}><Chip on={st.mode === "hand"} label="✋ হাত ও কলম সহ" onPress={() => set("mode", "hand")} /><Chip on={st.mode === "auto"} label="✨ অটোমেটিক (হাত ছাড়া)" onPress={() => set("mode", "auto")} /></View>
        <Text style={s.h}>ভিডিওর সময়</Text>
        <View style={s.row}>{[15, 30, 60].map((v) => <Chip key={v} on={st.seconds === v} label={v === 60 ? "১ মিনিট" : v + " সেকেন্ড"} onPress={() => { set("seconds", v); clock.current.t = 0; setT(0); }} />)}</View>
        <Text style={s.h}>আঁকার গতি</Text>
        <View style={s.row}>{(["slow", "normal", "fast"] as const).map((v) => <Chip key={v} on={st.speed === v} label={v === "slow" ? "ধীর" : v === "normal" ? "স্বাভাবিক" : "দ্রুত"} onPress={() => set("speed", v)} />)}</View>
        <Text style={s.h}>কাগজ</Text>
        <View style={s.row}>{(["paper", "notebook", "canvas"] as const).map((v) => <Chip key={v} on={st.bg === v} label={v === "paper" ? "সাদা কাগজ" : v === "notebook" ? "খাতা" : "ক্যানভাস"} onPress={() => set("bg", v)} />)}</View>
        <Text style={s.h}>কালির রং ও কলমের মোটা</Text>
        <View style={s.row}><Chip on={st.ink === "black"} label="⚫ কালো" onPress={() => set("ink", "black")} /><Chip on={st.ink === "blue"} label="🔵 নীল" onPress={() => set("ink", "blue")} />
          {[2, 3, 5, 7].map((v) => <Chip key={v} on={st.pen === v} label={`কলম ${v}`} onPress={() => set("pen", v)} />)}</View>
        <Text style={s.h}>রেখার খুঁটিনাটি</Text>
        <View style={s.row}>{[[0.3, "কম"], [0.7, "মাঝারি"], [1, "বেশি"], [1.5, "অতি বেশি"]].map(([v, l]) => <Chip key={String(v)} on={detail === v} label={String(l)} onPress={() => redetect(v as number)} />)}</View>
        <Text style={s.h}>মিউজিক (ঐচ্ছিক)</Text>
        <View style={s.row}><Chip on={!!music} label={music ? "🎵 " + music.name.slice(0, 22) : "🎵 নিজের গান বাছুন"} onPress={pickMusic} />{music ? <Chip on={false} label="✖ বাদ" onPress={() => setMusic(null)} /> : null}</View>
        {music ? <View style={s.row}>{[0.2, 0.5, 0.8].map((v) => <Chip key={v} on={mvol === v} label={"ভলিউম " + Math.round(v * 100) + "%"} onPress={() => setMvol(v)} />)}</View> : null}

        <Text style={s.h}>MP4 সেভ</Text>
        <View style={s.row}><Chip on={q === 720} label="720p" onPress={() => setQ(720)} /><Chip on={q === 1080} label="1080p" onPress={() => setQ(1080)} /></View>
        {!exportAvailable() ? <Text style={{ color: C.danger, marginTop: 8 }}>এক্সপোর্ট শুধু ইনস্টল করা APK-তে চলে। এখানে (Expo Go/ওয়েব) শুধু প্রিভিউ দেখা যায়।</Text> : null}
        <TouchableOpacity onPress={exportIt} disabled={!plan || expBusy || !exportAvailable()} style={[s.big, { marginTop: 12, opacity: !plan || !exportAvailable() ? 0.4 : 1 }]}><Text style={{ color: "#111", fontWeight: "800" }}>🎬 MP4 ভিডিও বানান</Text></TouchableOpacity>
        {expBusy ? <View style={{ marginTop: 10 }}><View style={{ height: 8, backgroundColor: C.panel2, borderRadius: 4 }}><View style={{ height: 8, width: `${Math.round(pct * 100)}%`, backgroundColor: C.accent, borderRadius: 4 }} /></View>
          <Text style={{ color: C.dim, marginTop: 4 }}>{msg}</Text><TouchableOpacity onPress={() => { cancel.current = true; }}><Text style={{ color: C.danger, marginTop: 6 }}>✖ বাতিল</Text></TouchableOpacity></View> : null}
        {done ? <View style={s.row}><TouchableOpacity onPress={save} style={s.btn}><Text style={s.btnT}>💾 গ্যালারিতে সেভ</Text></TouchableOpacity><TouchableOpacity onPress={share} style={[s.btn, { marginLeft: 8, backgroundColor: C.panel2 }]}><Text style={{ color: C.text, fontWeight: "700" }}>📤 শেয়ার</Text></TouchableOpacity></View> : null}
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  h: { color: C.text, fontWeight: "700", marginTop: 16, marginBottom: 6, fontSize: 15 },
  row: { flexDirection: "row", flexWrap: "wrap", marginTop: 4 },
  chip: { backgroundColor: C.panel2, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8, marginRight: 8, marginBottom: 8 }, chipOn: { backgroundColor: C.accent },
  big: { backgroundColor: C.accent, borderRadius: 12, padding: 14, alignItems: "center" },
  btn: { backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 }, btnT: { color: "#111", fontWeight: "800" },
});
