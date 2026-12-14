// J.A.R.V.I.S — ভয়েস/লেখায় নির্দেশ দিলে সত্যিই অ্যাপের ফিচার চালায়। মোছা/শেয়ার শুধু স্পষ্ট অনুমতির পর।
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Linking, PermissionsAndroid, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { BlurMask, Canvas, Circle, Group, Path, Rect, Skia, vec, LinearGradient } from "@shopify/react-native-skia";
import * as Speech from "expo-speech";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { askAI, isConfigured, AiConfig, ChatMsg } from "../lib/aiClient";
import { clearChat, loadAiConfig, loadChat, saveAiConfig, saveChat } from "../lib/aiStore";
import StudioExport from "../../modules/studio-export";
import { Action, NEEDS_CONSENT, Screen, confirmAnswer, parseBest, parseCommand } from "../lib/jarvis";
import { deleteMovie, listMovies, loadMovie } from "../lib/storage";
import { packProject } from "../lib/projectFile";
import { APP_INFO, ROOT, expoFs } from "../selfdev/runtime";
import { addHistory, planChange, saveChange, transition, checkUpdate, createBackup, listBackups, parseReleases, restoreBackup, runHealth } from "../selfdev/core";

type Mode = "idle" | "listening" | "thinking" | "speaking";
type Msg = { who: "me" | "jarvis"; text: string };
const CY = "#19d3ff", CY2 = "#7df9ff", BG = "#020b16";

export default function JarvisScreen({ onBack, onNav, onStory, onNewProject, onOpenProject }: {
  onBack: () => void; onNav: (to: Screen) => void; onStory: (text?: string) => void; onNewProject: (name: string) => void; onOpenProject: (id: string) => void;
}) {
  const { width } = useWindowDimensions(), H = 230, cx = width / 2, cy = H / 2;
  const [msgs, setMsgs] = useState<Msg[]>([{ who: "jarvis", text: "নমস্কার, আমি জার্ভিস। মাইক চেপে বাংলায় বা ইংরেজিতে বলুন, অথবা লিখে নির্দেশ দিন। \"সাহায্য\" বললে সব কাজের তালিকা বলব।" }]);
  const [input, setInput] = useState(""), [mode, setMode] = useState<Mode>("idle"), [lang, setLang] = useState<"bn-IN" | "en-US">("bn-IN");
  const [pending, setPending] = useState<Action | null>(null), [tick, setTick] = useState(0);
  const [ai, setAi] = useState<AiConfig | null>(null), [hist, setHist] = useState<ChatMsg[]>([]), [showCfg, setShowCfg] = useState(false), [cu, setCu] = useState(""), [ca, setCa] = useState(""), [ct, setCt] = useState("");
  useEffect(() => { loadAiConfig().then((c) => { setAi(c); if (c) { setCu(c.url); setCa(c.anon); setCt(c.token); } }); loadChat().then(setHist); }, []);
  const scroll = useRef<ScrollView>(null), noBn = useRef(false), voiceId = useRef<string | undefined>(undefined);

  useEffect(() => { const id = setInterval(() => setTick((n) => (n + 1) % 100000), 33); return () => clearInterval(id); }, []);
  useEffect(() => { Speech.getAvailableVoicesAsync().then((v) => {
      const bn = v.filter((x) => x.language?.toLowerCase().replace("_", "-").startsWith("bn"));
      noBn.current = bn.length === 0;
      // সেরা বাংলা ভয়েস: উন্নত মান আগে, তারপর বাংলাদেশ/ভারত, তারপর ইন্টারনেট-ছাড়া চলে এমনটা
      const score = (x: any) => (String(x.quality).toLowerCase().includes("enhanced") ? 4 : 0) + (x.networkConnectionRequired ? 0 : 1) + (/bn[-_]IN/i.test(x.language) ? 1 : 0);
      voiceId.current = bn.sort((a, b) => score(b) - score(a))[0]?.identifier;
    }).catch(() => {}); return () => { Speech.stop(); try { StudioExport?.stopListen(); } catch { /* */ } }; }, []);

  const add = (m: Msg) => { setMsgs((x) => [...x.slice(-40), m]); setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50); };
  const say = (text: string) => {
    add({ who: "jarvis", text });
    Speech.stop(); setMode("speaking");
    Speech.speak(text, { language: "bn-IN", voice: voiceId.current, rate: 0.9, pitch: 1.0, onDone: () => setMode("idle"), onStopped: () => setMode("idle"), onError: () => setMode("idle") });
    if (noBn.current) { noBn.current = false; add({ who: "jarvis", text: "(জানিয়ে রাখি: ফোনে বাংলা ভয়েস ইনস্টল না থাকলে আমার কথা শোনা যাবে না। ফোনের Settings → Text-to-speech-এ বাংলা ভয়েস ডাউনলোড করুন।)" }); }
  };

  /** কাজ চালানো। মোছা/শেয়ার confirmed ছাড়া কখনো নয় */
  const exec = async (a: Action, confirmed = false) => {
    if (NEEDS_CONSENT(a) && !confirmed) throw new Error("অনুমতি ছাড়া এই কাজ করা যাবে না");
    switch (a.t) {
      case "changeReq": { if (!confirmed) throw new Error("অনুমতি ছাড়া অনুরোধ অনুমোদন করা যাবে না"); const c = planChange(a.text.slice(0, 70), a.text); await saveChange(expoFs, ROOT, transition(c, "approved", true)); return say(`অনুরোধ সংরক্ষিত ও অনুমোদিত। প্রভাবিত অংশ: ${c.area.join(", ")}। অ্যাপে কিছু বদলায়নি। এবার ডেভেলপমেন্ট-সেশনে আমাকে বলুন, কাজটা করে নতুন APK দেব।`); }
      case "selfdev": {
        if (a.op === "backup") { const m = await createBackup(expoFs, ROOT, APP_INFO, "manual"); return say(`ব্যাকআপ নেওয়া ও যাচাই হয়েছে। ${m.files.length}টি ফাইল সুরক্ষিত।`); }
        if (a.op === "health") { const h = await runHealth(expoFs, ROOT, APP_INFO), bad = h.items.filter((i) => i.status !== "ok"); return say(bad.length ? `${h.ok}টি ঠিক, ${bad.length}টিতে সমস্যা: ${bad.slice(0, 3).map((i) => i.label + " — " + i.detail).join("; ")}` : "সব ঠিক আছে। কোনো সমস্যা পাইনি।"); }
        if (a.op === "update") { const r = await fetch("https://api.github.com/repos/gv368767-tech/bengali-cartoon-animator/releases?per_page=30"); if (!r.ok) return say("রিলিজ-তালিকা আনা যায়নি। ইন্টারনেট দেখুন।"); const u = checkUpdate(parseReleases(await r.json()), APP_INFO); await addHistory(expoFs, ROOT, { kind: "update", status: "info", title: "আপডেট-পরীক্ষা (জার্ভিস)", detail: u.message }); return say(u.message + (u.state === "newer" ? "। ডাউনলোডের জন্য অ্যাপ-সেবা পর্দায় যান, সেখানে লিংক আছে।" : "")); }
        if (a.op === "restore") { if (!confirmed) throw new Error("অনুমতি ছাড়া পুনরুদ্ধার করা যাবে না"); const b = (await listBackups(expoFs, ROOT)).find((x) => x.kind === "manual") ?? (await listBackups(expoFs, ROOT))[0]; if (!b) return say("কোনো ব্যাকআপ নেই, তাই কিছু ফেরাতে পারছি না।"); const r = await restoreBackup(expoFs, ROOT, APP_INFO, b.id, true); return say(r.ok ? `${r.restored}টি ফাইল ফিরিয়েছি।` : `পুনরুদ্ধার হয়নি${r.rolledBack ? ", আগের অবস্থায় ফিরেছি" : ""}: ${r.problems[0] ?? ""}`); }
        return;
      }
      case "phone": {
        if (!StudioExport) throw new Error("ফোন-নিয়ন্ত্রণ শুধু ইনস্টল করা APK-তে চলে।"); const p = a.act;
        if ((p.op === "alarm" || p.op === "timer") && !confirmed) throw new Error("অনুমতি ছাড়া অ্যালার্ম/টাইমার সেট করা যাবে না");
        if (p.op === "flash") return void (await StudioExport.phoneFlashlight(p.on));
        if (p.op === "openApp") { const name = await StudioExport.phoneOpenApp(p.name); return say(`${name} খুলেছি।`); }
        if (p.op === "alarm") { await StudioExport.phoneSetAlarm(p.h, p.m, p.label); return say("ঘড়ি-অ্যাপ খুলেছি। সেখানে সময় দেখে নিশ্চিত করুন।"); }
        if (p.op === "timer") { await StudioExport.phoneSetTimer(p.sec, p.label); return say("ঘড়ি-অ্যাপ খুলেছি। সেখানে টাইমার নিশ্চিত করুন।"); }
        if (p.op === "settings") return void (await StudioExport.phoneOpenSettings(p.kind));
        if (p.op === "media") return void (await StudioExport.phoneMedia(p.media));
        return;
      }
      case "nav": return onNav(a.to);
      case "story": return onStory(a.text);
      case "newProject": return onNewProject(a.name);
      case "openProject": return onOpenProject(a.id);
      case "deleteProject": await deleteMovie(a.id); return say(`"${a.name}" প্রজেক্ট মুছে ফেলা হয়েছে।`);
      case "shareProject": {
        const m = await loadMovie(a.id), safe = m.name.replace(/[^\p{L}\p{N}_-]+/gu, "_") || "project", uri = (FileSystem.cacheDirectory ?? "") + safe + ".bcsproj";
        await FileSystem.writeAsStringAsync(uri, packProject(m));
        if (!(await Sharing.isAvailableAsync())) throw new Error("শেয়ার করার সুবিধা নেই");
        await Sharing.shareAsync(uri, { mimeType: "application/octet-stream", dialogTitle: "প্রজেক্ট শেয়ার (.bcsproj)" });
      }
    }
  };

  const handle = async (alts: string[]) => {
    const spoken = alts[0] ?? ""; if (!spoken.trim()) return;
    add({ who: "me", text: spoken }); setMode("thinking");
    try {
      const projects = (await listMovies()).map((p) => ({ id: p.id, name: p.name })), ctx = { projects };
      if (pending) {
        const ans = confirmAnswer(alts.join(" । ").split(" । ")[0]);
        if (ans === "yes") { const p = pending; setPending(null); await exec(p, true); if (p.t === "shareProject") say("শেয়ার-মেনু খুলেছি।"); return setMode((m) => (m === "thinking" ? "idle" : m)); }
        if (ans === "no") { setPending(null); return say("ঠিক আছে, কিছুই করছি না।"); }
        setPending(null); // অন্য কথা: আগের অনুরোধ বাতিল, নতুনটা বোঝা
      }
      const { res } = parseBest(alts, ctx);
      if (res.kind === "unknown" && !res.ask && !res.action) { // কমান্ড নয় → AI চ্যাট
        if (!isConfigured(ai)) { say(res.reply + " (সাধারণ প্রশ্নের উত্তরের জন্য ⚙ থেকে AI ব্যাকএন্ড সেট করুন।)"); return; }
        const h = [...hist, { role: "user" as const, content: spoken }]; setHist(h);
        try { const reply = await askAI(ai, h, lang === "en-US" ? "en" : "bn", (u, i) => fetch(u, i) as any); const h2 = [...h, { role: "assistant" as const, content: reply }]; setHist(h2); void saveChat(h2); say(reply); }
        catch (e: any) { say("AI থেকে উত্তর আনা যায়নি: " + String(e?.message ?? e)); }
        return;
      }
      say(res.reply);
      if (res.ask) setPending(res.ask);
      else if (res.action) await exec(res.action);
      else setMode((m) => (m === "thinking" ? "idle" : m));
    } catch (e: any) { say("কাজটি করা যায়নি: " + String(e?.message ?? e)); }
  };

  const send = () => { const t = input.trim(); if (!t) return; setInput(""); void handle([t]); };
  const mic = async () => {
    if (mode === "listening") { try { await StudioExport?.stopListen(); } catch { /* */ } return; }
    if (!StudioExport) return add({ who: "jarvis", text: "ভয়েস শোনা শুধু ইনস্টল করা APK-তে চলে। এখানে লিখে নির্দেশ দিন।" });
    if (Platform.OS === "android") { const g = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO); if (g !== PermissionsAndroid.RESULTS.GRANTED) { add({ who: "jarvis", text: g === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? "মাইক্রোফোনের অনুমতি বন্ধ করা আছে। ফোনের সেটিংস → অ্যাপ → Bengali Cartoon Studio → অনুমতি → মাইক্রোফোন চালু করুন। অথবা লিখে নির্দেশ দিন।" : "মাইক্রোফোনের অনুমতি ছাড়া ভয়েস শুনতে পারব না। অনুমতি দিন, অথবা লিখে নির্দেশ দিন।" }); if (g === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) Linking.openSettings().catch(() => {}); return; } }
    Speech.stop(); setMode("listening");
    const tries = lang === "bn-IN" ? ["bn-IN", "bn-BD", "bn"] : [lang]; let lastErr = "";
    for (const L of tries) {
      try { const alts: string[] = JSON.parse(await StudioExport.listen(L)); await handle(alts); return; }
      catch (e: any) { lastErr = String(e?.message ?? e); if (!lastErr.includes("সমর্থিত নয়")) break; }
    }
    setMode("idle");
    add({ who: "jarvis", text: lastErr.includes("সমর্থিত নয়") ? "আপনার ফোনের Google ভয়েস-সেবায় বাংলা বসানো নেই। ঠিক করতে: ফোনের Settings → Google → (Apps) → Google অ্যাপের Settings → Voice → Languages-এ \"বাংলা (ভারত)\" যোগ করুন ও অফলাইন প্যাক নামান। না হলে আপাতত লিখে নির্দেশ দিন, লেখা সবসময় কাজ করে।" : lastErr });
  };

  // ---- হলোগ্রাফিক রিং ----
  const rings = useMemo(() => {
    const arc = (r: number, a0: number, sw: number) => { const p = Skia.Path.Make(); p.addArc({ x: cx - r, y: cy - r, width: r * 2, height: r * 2 }, a0, sw); return p; };
    return { a: [arc(96, 0, 70), arc(96, 120, 70), arc(96, 240, 70)], b: [arc(78, 20, 110), arc(78, 200, 110)], c: [arc(60, 0, 40), arc(60, 90, 40), arc(60, 180, 40), arc(60, 270, 40)] };
  }, [cx, cy]);
  const t = tick / 30, amp = mode === "listening" ? 1 : mode === "speaking" ? 0.8 : mode === "thinking" ? 0.4 : 0.12, speed = mode === "thinking" ? 3 : mode === "idle" ? 0.6 : 1.4;
  const rot = (k: number) => ({ rotate: (t * speed * k * Math.PI) / 180 * 40 });
  const bars = Array.from({ length: 21 }, (_, i) => Math.max(3, 4 + amp * 26 * Math.abs(Math.sin(t * 6 + i * 0.7) * Math.cos(t * 3.1 + i * 0.3))));
  const status = mode === "listening" ? "শুনছি…" : mode === "thinking" ? "ভাবছি…" : mode === "speaking" ? "বলছি…" : "প্রস্তুত";

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: BG, paddingTop: 40 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14 }}>
        <TouchableOpacity onPress={onBack}><Text style={{ color: CY, fontSize: 16 }}>← ফিরুন</Text></TouchableOpacity>
        <Text style={s.title}>J.A.R.V.I.S</Text>
      </View>
      <Canvas style={{ width, height: H }}>
        <Rect x={0} y={0} width={width} height={H}><LinearGradient start={vec(0, 0)} end={vec(0, H)} colors={["#03121f", BG]} /></Rect>
        {Array.from({ length: 8 }, (_, i) => <Rect key={"g" + i} x={0} y={(H / 8) * i} width={width} height={1} color="#0a2a40" opacity={0.5} />)}
        <Circle cx={cx} cy={cy} r={30 + amp * 8 * (0.6 + 0.4 * Math.sin(t * 5))} color={CY} opacity={0.18 + amp * 0.2}><BlurMask blur={14} style="normal" /></Circle>
        <Circle cx={cx} cy={cy} r={22} color={CY2} opacity={0.85}><BlurMask blur={5} style="solid" /></Circle>
        <Group origin={{ x: cx, y: cy }} transform={[rot(1)]}>{rings.a.map((p, i) => <Path key={i} path={p} style="stroke" strokeWidth={4} color={CY} strokeCap="round"><BlurMask blur={3} style="solid" /></Path>)}</Group>
        <Group origin={{ x: cx, y: cy }} transform={[rot(-1.6)]}>{rings.b.map((p, i) => <Path key={i} path={p} style="stroke" strokeWidth={2.5} color={CY2} strokeCap="round" opacity={0.9} />)}</Group>
        <Group origin={{ x: cx, y: cy }} transform={[rot(2.4)]}>{rings.c.map((p, i) => <Path key={i} path={p} style="stroke" strokeWidth={2} color={CY} strokeCap="round" opacity={0.8} />)}</Group>
        <Circle cx={cx} cy={cy} r={108} style="stroke" strokeWidth={1} color={CY} opacity={0.5} />
        {bars.map((h, i) => <Rect key={"b" + i} x={cx - 105 + i * 10} y={H - 22 - h / 2} width={5} height={h} color={CY} opacity={0.35 + amp * 0.5} />)}
      </Canvas>
      <Text style={[s.status, { color: mode === "listening" ? "#7dff9a" : CY2 }]}>● {status}</Text>
      <View style={{ flexDirection: "row", paddingHorizontal: 10, marginBottom: 4 }}>
        <TouchableOpacity style={s.tab} onPress={() => { if (!isConfigured(ai)) { setShowCfg(true); add({ who: "jarvis", text: "AI চ্যাটের জন্য আগে ব্যাকএন্ড সেট করুন (নিচের ফর্মে)।" }); } else add({ who: "jarvis", text: `AI চ্যাট চালু আছে (${hist.length} বার্তার ইতিহাস)। কমান্ড ছাড়া যেকোনো প্রশ্ন লিখুন বা বলুন।` }); }}><Text style={s.tabT}>💬 AI চ্যাট</Text></TouchableOpacity>
        <TouchableOpacity style={s.tab} onPress={() => onNav("aiimg")}><Text style={s.tabT}>🎨 কার্টুন মেকার</Text></TouchableOpacity>
        <TouchableOpacity style={s.tab} onPress={() => add({ who: "jarvis", text: "ফোন-নিয়ন্ত্রণ: \"টর্চ জ্বালাও/নিভাও\", \"সকাল ৭টায় অ্যালার্ম দাও\" (অনুমতি নেব), \"৫ মিনিটের টাইমার\", \"ইউটিউব খোলো\", \"ওয়াইফাই সেটিংস খোলো\", \"পরের গান\", \"গান থামাও\"। রিমাইন্ডার অ্যালার্ম/টাইমার হিসেবে সেট হয়।" })}><Text style={s.tabT}>📱 ফোন কন্ট্রোল</Text></TouchableOpacity>
        <TouchableOpacity style={[s.tab, { paddingHorizontal: 10 }]} onPress={() => setShowCfg((v) => !v)}><Text style={s.tabT}>⚙</Text></TouchableOpacity>
      </View>
      {showCfg ? <View style={s.ask}><Text style={{ color: "#bff3ff", fontWeight: "700", marginBottom: 4 }}>AI সেটিং (API-কী অ্যাপে থাকে না — supabase/README-ai.md)</Text>
        <TextInput value={cu} onChangeText={setCu} placeholder="ব্যাকএন্ড URL (https://…/functions/v1/jarvis-ai)" placeholderTextColor="#3d6a82" autoCapitalize="none" autoCorrect={false} style={[s.input, s.cfgIn]} />
        <TextInput value={ca} onChangeText={setCa} placeholder="Supabase anon (public) key" placeholderTextColor="#3d6a82" autoCapitalize="none" autoCorrect={false} style={[s.input, s.cfgIn, { marginTop: 6 }]} />
        <TextInput value={ct} onChangeText={setCt} placeholder="APP_TOKEN (ঐচ্ছিক)" placeholderTextColor="#3d6a82" autoCapitalize="none" autoCorrect={false} style={[s.input, s.cfgIn, { marginTop: 6 }]} />
        <View style={{ flexDirection: "row", marginTop: 8 }}>
          <TouchableOpacity style={[s.btn, { backgroundColor: CY }]} onPress={async () => { const c = { url: cu.trim().replace(/\/+$/, ""), anon: ca.trim(), token: ct.trim() }; if (!isConfigured(c)) return add({ who: "jarvis", text: "URL https:// দিয়ে শুরু হতে হবে।" }); await saveAiConfig(c); setAi(c); setShowCfg(false); add({ who: "jarvis", text: "AI সেটিং সংরক্ষিত। এবার যেকোনো প্রশ্ন করুন।" }); }}><Text style={[s.btnT, { color: "#021018" }]}>সংরক্ষণ</Text></TouchableOpacity>
          <TouchableOpacity style={[s.btn, { backgroundColor: "#5a2222", marginLeft: 8 }]} onPress={() => Alert.alert("চ্যাট-ইতিহাস মুছবেন?", `${hist.length}টি বার্তা মুছে যাবে। মুছব?`, [{ text: "না", style: "cancel" }, { text: "হ্যাঁ, মুছুন", style: "destructive", onPress: async () => { await clearChat(); setHist([]); add({ who: "jarvis", text: "চ্যাট-ইতিহাস মুছেছি।" }); } }])}><Text style={s.btnT}>🗑 ইতিহাস</Text></TouchableOpacity>
        </View></View> : null}
      <ScrollView ref={scroll} style={{ flex: 1, paddingHorizontal: 12 }} contentContainerStyle={{ paddingBottom: 8 }}>
        {msgs.map((m, i) => <View key={i} style={[s.bubble, m.who === "me" ? s.me : s.jv]}><Text style={{ color: m.who === "me" ? "#d8f6ff" : "#bff3ff", fontSize: 15 }}>{m.text}</Text></View>)}
      </ScrollView>
      {pending ? <View style={s.ask}><Text style={{ color: "#ffd479", marginBottom: 6, fontWeight: "700" }}>⚠ অনুমতি লাগবে — এই কাজ আপনার সম্মতি ছাড়া হবে না</Text>
        <View style={{ flexDirection: "row" }}><TouchableOpacity style={[s.btn, { backgroundColor: "#d9534f" }]} onPress={() => { const p = pending; setPending(null); exec(p, true).then(() => p.t === "shareProject" && say("শেয়ার-মেনু খুলেছি।")).catch((e) => Alert.alert("ত্রুটি", String(e?.message ?? e))); }}><Text style={s.btnT}>হ্যাঁ, অনুমতি দিচ্ছি</Text></TouchableOpacity>
          <TouchableOpacity style={[s.btn, { backgroundColor: "#1d4a63", marginLeft: 8 }]} onPress={() => { setPending(null); say("ঠিক আছে, কিছুই করছি না।"); }}><Text style={s.btnT}>না</Text></TouchableOpacity></View></View> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 44, paddingHorizontal: 10 }}>
        {["গল্প থেকে ভিডিও বানাও", "হাতে আঁকা ভিডিও", "নতুন অ্যানিমেশন", "একটা গল্প শোনাও", "আমার প্রজেক্ট দেখাও", "সাহায্য"].map((q) => <TouchableOpacity key={q} onPress={() => handle([q])} style={s.chip}><Text style={{ color: CY2, fontSize: 13 }}>{q}</Text></TouchableOpacity>)}
      </ScrollView>
      <View style={{ flexDirection: "row", paddingHorizontal: 10, paddingTop: 6 }}>
        {(["bn-IN", "en-US"] as const).map((l) => <TouchableOpacity key={l} onPress={() => setLang(l)} style={[s.lang, lang === l && s.langOn]}><Text style={{ color: lang === l ? "#021018" : CY2, fontWeight: "700" }}>{l === "bn-IN" ? "বাংলা" : "English"}</Text></TouchableOpacity>)}
        <Text style={{ color: "#4b8aa6", alignSelf: "center", marginLeft: 8, fontSize: 12 }}>শোনার ভাষা</Text>
      </View>
      <View style={s.row}>
        <TextInput value={input} onChangeText={setInput} onSubmitEditing={send} placeholder="লিখে নির্দেশ দিন…" placeholderTextColor="#3d6a82" style={s.input} returnKeyType="send" />
        <TouchableOpacity onPress={send} style={s.send}><Text style={{ color: "#021018", fontWeight: "800" }}>পাঠান</Text></TouchableOpacity>
        <TouchableOpacity onPress={mic} style={[s.mic, mode === "listening" && { backgroundColor: "#37e07a" }]}><Text style={{ fontSize: 26 }}>{mode === "listening" ? "⏹" : "🎤"}</Text></TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  title: { color: CY, fontSize: 22, fontWeight: "900", letterSpacing: 4, marginLeft: 16 },
  status: { textAlign: "center", fontWeight: "700", marginVertical: 4 },
  bubble: { maxWidth: "88%", padding: 10, borderRadius: 12, marginTop: 8, borderWidth: 1 },
  jv: { alignSelf: "flex-start", backgroundColor: "#06223a", borderColor: "#0f5a80" }, me: { alignSelf: "flex-end", backgroundColor: "#0b3d52", borderColor: CY },
  ask: { backgroundColor: "#2a2208", borderColor: "#8a6d1a", borderWidth: 1, margin: 10, padding: 10, borderRadius: 10 },
  btn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 }, btnT: { color: "#fff", fontWeight: "800" },
  chip: { borderColor: "#0f5a80", borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, marginRight: 8, height: 34 },
  lang: { borderColor: "#0f5a80", borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 5, marginRight: 8 }, langOn: { backgroundColor: CY },
  tab: { borderColor: "#19d3ff", borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, marginRight: 6, backgroundColor: "#04243a" }, tabT: { color: "#7df9ff", fontWeight: "700", fontSize: 12 },
  row: { flexDirection: "row", padding: 10, paddingBottom: 18, alignItems: "center" },
  cfgIn: { flex: 0, height: 46, color: "#d8f6ff", textAlignVertical: "center" },
  input: { flex: 1, backgroundColor: "#041a2b", color: "#d8f6ff", borderColor: "#0f5a80", borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  send: { backgroundColor: CY, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, marginLeft: 8 },
  mic: { backgroundColor: "#0f5a80", borderRadius: 30, width: 54, height: 54, alignItems: "center", justifyContent: "center", marginLeft: 8 },
});
