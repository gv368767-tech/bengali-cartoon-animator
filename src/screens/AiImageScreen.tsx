// AI কার্টুন ছবি-মেকার: বর্ণনা (বাংলা/ইংরেজি) + স্টাইল/পটভূমি/দৃশ্য → ব্যাকএন্ডের AI ছবি → প্রিভিউ → ফোনে সংরক্ষণ/শেয়ার।
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from "react-native";
import * as Sharing from "expo-sharing";
import { genImage, isConfigured, AiConfig } from "../lib/aiClient";
import { loadAiConfig, saveAiConfig, saveImage } from "../lib/aiStore";

const CY = "#19d3ff", BG = "#020b16";
const STYLES = ["২D কার্টুন", "গ্রামবাংলার কার্টুন", "রঙিন বাচ্চাদের বই", "জলরঙ", "অ্যানিমে"], BGS = ["গ্রামের উঠোন", "নদীর ধার", "ধানক্ষেত", "শহরের রাস্তা", "ঘরের ভেতর", "সাদা পটভূমি"], SCENES = ["সকাল", "দুপুর", "সন্ধ্যা", "বৃষ্টির দিন", "রাত", "উৎসব"];
const Chip = ({ on, t, f }: { on: boolean; t: string; f: () => void }) => <TouchableOpacity onPress={f} style={[s.chip, on && { backgroundColor: CY }]}><Text style={{ color: on ? "#021018" : "#bff3ff", fontWeight: on ? "800" : "500" }}>{t}</Text></TouchableOpacity>;

export default function AiImageScreen({ onBack }: { onBack: () => void }) {
  const { width } = useWindowDimensions(), iw = width - 32;
  const [cfg, setCfg] = useState<AiConfig | null>(null), [cu, setCu] = useState(""), [ca, setCa] = useState(""), [ct, setCt] = useState(""), [showCfg, setShowCfg] = useState(false);
  const [prompt, setPrompt] = useState(""), [style, setStyle] = useState(STYLES[0]), [bg, setBg] = useState(BGS[0]), [scene, setScene] = useState(SCENES[0]);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [img, setImg] = useState<{ uri: string; b64: string; mime: string } | null>(null), [saved, setSaved] = useState(""), [sec, setSec] = useState(0);
  useEffect(() => { loadAiConfig().then((c) => { setCfg(c); if (c) { setCu(c.url); setCa(c.anon); setCt(c.token); } else setShowCfg(true); }); }, []);
  useEffect(() => { if (!busy) return; setSec(0); const id = setInterval(() => setSec((x) => x + 1), 1000); return () => clearInterval(id); }, [busy]);
  const saveCfg = async () => { const c = { url: cu.trim(), anon: ca.trim(), token: ct.trim() }; if (!isConfigured(c)) return setErr("ব্যাকএন্ড URL https:// দিয়ে শুরু হতে হবে।"); await saveAiConfig(c); setCfg(c); setShowCfg(false); setErr(""); };
  const make = async () => {
    if (!cfg || !isConfigured(cfg)) { setShowCfg(true); return setErr("আগে AI ব্যাকএন্ড সেট করুন (supabase/README-ai.md দেখুন)।"); }
    setBusy(true); setErr(""); setImg(null); setSaved("");
    try { const r = await genImage(cfg, { prompt, style, background: bg, scene }, (u, i) => fetch(u, i) as any); const uri = await saveImage(r.data, r.mime); setImg({ uri, b64: r.data, mime: r.mime }); setSaved(uri); }
    catch (e: any) { setErr(String(e?.message ?? e)); } setBusy(false);
  };
  const share = async () => { if (!img) return; Alert.alert("ছবি শেয়ার", "শেয়ার-মেনু খুলব। শুধু আপনি বাছা অ্যাপে যাবে। এগোব?", [{ text: "না", style: "cancel" }, { text: "হ্যাঁ", onPress: async () => { try { if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(img.uri, { mimeType: img.mime, dialogTitle: "কার্টুন ছবি" }); } catch (e: any) { setErr(String(e?.message ?? e)); } } }]); };
  return (
    <View style={{ flex: 1, backgroundColor: BG, paddingTop: 40 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14 }}><TouchableOpacity onPress={onBack}><Text style={{ color: CY, fontSize: 16 }}>← ফিরুন</Text></TouchableOpacity><Text style={s.title}>AI কার্টুন মেকার</Text><TouchableOpacity onPress={() => setShowCfg((v) => !v)} style={{ marginLeft: "auto" }}><Text style={{ color: CY, fontSize: 20 }}>⚙</Text></TouchableOpacity></View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        {showCfg ? <View style={s.box}>
          <Text style={s.h}>AI ব্যাকএন্ড (আপনার নিজের Supabase Edge Function)</Text>
          <Text style={s.dim}>API-কী অ্যাপে থাকে না — ব্যাকএন্ডের Secrets-এ থাকে। ধাপ: supabase/README-ai.md</Text>
          <TextInput value={cu} onChangeText={setCu} placeholder="https://…supabase.co/functions/v1/jarvis-ai" placeholderTextColor="#3d6a82" autoCapitalize="none" style={s.input} />
          <TextInput value={ca} onChangeText={setCa} placeholder="Supabase anon (public) key" placeholderTextColor="#3d6a82" autoCapitalize="none" style={s.input} />
          <TextInput value={ct} onChangeText={setCt} placeholder="APP_TOKEN (ঐচ্ছিক)" placeholderTextColor="#3d6a82" autoCapitalize="none" style={s.input} />
          <TouchableOpacity onPress={saveCfg} style={s.btn}><Text style={s.btnT}>সংরক্ষণ</Text></TouchableOpacity></View> : null}
        <Text style={s.h}>কী আঁকব? (বাংলা বা English)</Text>
        <TextInput value={prompt} onChangeText={setPrompt} multiline placeholder="যেমন: একটি ছোট্ট মেয়ে ধানক্ষেতে ঘুড়ি ওড়াচ্ছে" placeholderTextColor="#3d6a82" style={[s.input, { minHeight: 70, textAlignVertical: "top" }]} />
        <Text style={s.h}>স্টাইল</Text><View style={s.wrap}>{STYLES.map((x) => <Chip key={x} on={style === x} t={x} f={() => setStyle(x)} />)}</View>
        <Text style={s.h}>পটভূমি</Text><View style={s.wrap}>{BGS.map((x) => <Chip key={x} on={bg === x} t={x} f={() => setBg(x)} />)}</View>
        <Text style={s.h}>দৃশ্য/সময়</Text><View style={s.wrap}>{SCENES.map((x) => <Chip key={x} on={scene === x} t={x} f={() => setScene(x)} />)}</View>
        <TouchableOpacity disabled={busy} onPress={make} style={[s.btn, { marginTop: 14 }, busy && { opacity: 0.5 }]}><Text style={s.btnT}>🎨 ছবি তৈরি করুন</Text></TouchableOpacity>
        {busy ? <View style={{ alignItems: "center", marginTop: 14 }}><ActivityIndicator color={CY} /><Text style={s.dim}>AI ছবি তৈরি করছে… {sec} সেকেন্ড (সাধারণত ১৫–৬০ সেকেন্ড)</Text></View> : null}
        {err ? <View style={s.err}><Text style={{ color: "#ff8a8a", fontWeight: "700" }}>✗ হয়নি</Text><Text style={{ color: "#ffb3b3", marginTop: 4 }}>{err}</Text></View> : null}
        {img ? <View style={{ marginTop: 14 }}><Image source={{ uri: img.uri }} style={{ width: iw, height: iw, borderRadius: 12, backgroundColor: "#041a2b" }} resizeMode="contain" />
          <Text style={s.dim}>ফোনে সংরক্ষিত (অ্যাপের ভেতরে): {saved.split("/").pop()}</Text>
          <TouchableOpacity onPress={share} style={[s.btn, { marginTop: 8 }]}><Text style={s.btnT}>📤 শেয়ার / গ্যালারিতে সেভ</Text></TouchableOpacity></View> : null}
        <View style={s.box}><Text style={s.dim}>সত্য: ছবি তৈরি আপনার ব্যাকএন্ডের AI সেবার ওপর নির্ভর করে (বিনামূল্যের সীমা থাকতে পারে)। AI ভিডিও-জেনারেশন এখনও যোগ হয়নি — আমি নকল ভিডিও দেখাব না। ছবি হাতে-আঁকা-ভিডিও বা গল্প-মেকারে ব্যবহার করতে আগে গ্যালারিতে সেভ করুন।</Text></View>
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  title: { color: CY, fontSize: 18, fontWeight: "900", marginLeft: 14 }, h: { color: "#7df9ff", fontWeight: "700", marginTop: 14, marginBottom: 6 }, dim: { color: "#6aa7c2", fontSize: 12, marginTop: 6 },
  wrap: { flexDirection: "row", flexWrap: "wrap" }, chip: { borderColor: "#0f5a80", borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, marginRight: 8, marginBottom: 8 },
  input: { backgroundColor: "#041a2b", color: "#d8f6ff", borderColor: "#0f5a80", borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginTop: 8 },
  btn: { backgroundColor: CY, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 10 }, btnT: { color: "#021018", fontWeight: "800" },
  box: { backgroundColor: "#06223a", borderColor: "#0f5a80", borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 14 }, err: { backgroundColor: "#2a0d0d", borderColor: "#8a2a2a", borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 12 },
});
