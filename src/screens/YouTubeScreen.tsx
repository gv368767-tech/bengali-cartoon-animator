// JARVIS YouTube চ্যানেল ম্যানেজার: নিজের চ্যানেল। প্রতিটি আপলোডের আগে স্পষ্ট অনুমতি; কিছু মোছে/বদলায় না।
import React, { useEffect, useRef, useState } from "react";
import { Alert, Linking, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as FileSystem from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import { ChannelInfo, Comment, Creds, FetchFn, Meta, Tokens, VideoStat, analyze, createUploadSession, dailyIdeas, draftReply, freshTokens, getChannel, listComments, listVideos, makeDescription, makeTags, makeTitles, pollDeviceToken, startDeviceAuth, thumbUrl, validateMeta, apiErr } from "../lib/youtube";
import { forgetTokens, loadSaved, saveSaved } from "../lib/youtubeStore";

const CY = "#19d3ff", BG = "#020b16", f: FetchFn = (u, i) => fetch(u, i) as any;
type Tab = "link" | "stats" | "upload" | "comments" | "ideas";
const fmt = (n: number | null) => (n == null ? "লুকানো" : n.toLocaleString("en-IN"));

export default function YouTubeScreen({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<Tab>("link"), [creds, setCreds] = useState<Creds>({ clientId: "", clientSecret: "" }), [tokens, setTokens] = useState<Tokens | undefined>();
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [code, setCode] = useState<{ userCode: string; url: string } | null>(null);
  const [ch, setCh] = useState<ChannelInfo | null>(null), [vids, setVids] = useState<VideoStat[]>([]), [cms, setCms] = useState<Comment[]>([]), [drafts, setDrafts] = useState<Record<string, string>>({});
  const [topic, setTopic] = useState(""), [title, setTitle] = useState(""), [desc, setDesc] = useState(""), [tags, setTags] = useState(""), [privacy, setPrivacy] = useState<Meta["privacy"]>("private"), [when, setWhen] = useState(""), [shorts, setShorts] = useState(false), [kids, setKids] = useState(false);
  const [video, setVideo] = useState<{ uri: string; name: string; size: number; mime: string } | null>(null), [thumb, setThumb] = useState<{ uri: string; mime: string; size: number } | null>(null), [prog, setProg] = useState("");
  const cancel = useRef(false), tokRef = useRef<Tokens | undefined>(), credRef = useRef(creds);
  credRef.current = creds; tokRef.current = tokens;

  useEffect(() => { loadSaved().then((s) => { if (s.creds) setCreds(s.creds); if (s.tokens) { setTokens(s.tokens); setTab("stats"); } }); return () => { cancel.current = true; }; }, []);
  useEffect(() => { if (tab === "stats" && tokens && !ch) void refreshStats(); }, [tab, tokens]);

  /** ভ্যালিড টোকেন, দরকারে রিফ্রেশ করে সেভ */
  const token = async () => {
    const t = tokRef.current; if (!t) throw new Error("আগে চ্যানেল সংযুক্ত করুন।");
    const n = await freshTokens(credRef.current, t, f); if (n !== t) { setTokens(n); tokRef.current = n; await saveSaved({ creds: credRef.current, tokens: n }); } return n.access;
  };
  const run = async (fn: () => Promise<void>) => { setBusy(true); setMsg(""); try { await fn(); } catch (e: any) { setMsg(String(e?.message ?? e)); } finally { setBusy(false); } };

  const connect = () => run(async () => {
    const c = { clientId: creds.clientId.trim(), clientSecret: creds.clientSecret.trim() }; if (!c.clientId || !c.clientSecret) throw new Error("Client ID ও Client Secret দুটোই দিন।");
    await saveSaved({ creds: c }); cancel.current = false;
    const d = await startDeviceAuth(c, f); setCode({ userCode: d.userCode, url: d.url }); Linking.openURL(d.url).catch(() => {});
    let wait = d.interval; const end = Date.now() + d.expiresIn * 1000;
    while (!cancel.current && Date.now() < end) {
      await new Promise((r) => setTimeout(r, wait * 1000)); if (cancel.current) break;
      const r = await pollDeviceToken(c, d.deviceCode, f);
      if (r === "pending") continue; if (r === "slow") { wait += 5; continue; }
      setTokens(r); tokRef.current = r; await saveSaved({ creds: c, tokens: r }); setCode(null); setMsg("সংযোগ সফল ✅"); setTab("stats"); return;
    }
    setCode(null); if (!cancel.current) throw new Error("সময় শেষ। আবার চেষ্টা করুন।");
  });
  const disconnect = () => Alert.alert("সংযোগ বিচ্ছিন্ন?", "শুধু এই অ্যাপ থেকে লগইন-তথ্য মুছবে। ইউটিউবের কোনো ভিডিও/ডেটা মুছবে না।", [{ text: "না" }, { text: "হ্যাঁ", onPress: async () => { cancel.current = true; await forgetTokens(); setTokens(undefined); setCh(null); setVids([]); setCms([]); setTab("link"); } }]);

  const refreshStats = () => run(async () => { const t = await token(), c = await getChannel(t, f); setCh(c); setVids(await listVideos(t, c.uploadsPlaylist, f)); });
  const loadComments = () => run(async () => { const t = await token(); const c = ch ?? (await getChannel(t, f)); setCh(c); const l = await listComments(t, c.id, f); setCms(l); setDrafts(Object.fromEntries(l.map((x) => [x.id, draftReply(x)]))); if (!l.length) setMsg("কোনো মন্তব্য পাওয়া যায়নি।"); });

  const pickVideo = async () => { const r = await DocumentPicker.getDocumentAsync({ type: "video/*", copyToCacheDirectory: true }); if (r.canceled || !r.assets?.[0]) return; const a = r.assets[0], i: any = await FileSystem.getInfoAsync(a.uri); setVideo({ uri: a.uri, name: a.name, size: i.size ?? a.size ?? 0, mime: a.mimeType || "video/mp4" }); if (!title) setTitle(a.name.replace(/\.[^.]+$/, "")); };
  const pickThumb = async () => { const r = await DocumentPicker.getDocumentAsync({ type: ["image/png", "image/jpeg"], copyToCacheDirectory: true }); if (r.canceled || !r.assets?.[0]) return; const a = r.assets[0], i: any = await FileSystem.getInfoAsync(a.uri); if ((i.size ?? 0) > 2 * 1024 * 1024) return setMsg("থাম্বনেইল ২ MB-র কম হতে হবে।"); setThumb({ uri: a.uri, mime: a.mimeType || "image/jpeg", size: i.size ?? 0 }); };
  const gen = () => { const t = topic.trim() || title; if (!t) return setMsg("আগে বিষয় বা টাইটেল লিখুন।"); setTitle(makeTitles(t)[0]); setDesc(makeDescription(t, ch?.title)); setTags(makeTags(t).join(", ")); };

  const meta = (): Meta => ({ title, description: desc, tags: tags.split(",").map((x) => x.trim()).filter(Boolean), privacy: when.trim() ? "private" : privacy, publishAt: when.trim() ? new Date(when.trim().replace(" ", "T")).toISOString() : undefined, shorts, madeForKids: kids });
  const askUpload = () => {
    if (!video) return setMsg("আগে ভিডিও বেছে নিন.");
    let m: Meta; try { m = meta(); } catch { return setMsg("শিডিউলের তারিখ লিখুন এইভাবে: 2026-12-25 18:30"); }
    const errs = validateMeta(m); if (errs.length) return setMsg(errs.join(" "));
    const mb = (video.size / 1048576).toFixed(1);
    // স্পষ্ট অনুমতি: এই বোতাম ছাড়া আপলোড হয় না
    Alert.alert("আপলোডের অনুমতি", `চ্যানেল: ${ch?.title ?? "আপনার চ্যানেল"}\nফাইল: ${video.name} (${mb} MB)\nটাইটেল: ${m.title}\nপ্রাইভেসি: ${m.publishAt ? "প্রাইভেট → " + new Date(m.publishAt).toLocaleString() + "-এ নিজে পাবলিক" : m.privacy}\nশর্টস: ${m.shorts ? "হ্যাঁ" : "না"}${thumb ? "\nথাম্বনেইল: হ্যাঁ" : ""}\n\nআপলোড করব?`, [{ text: "না, বাতিল", style: "cancel" }, { text: "হ্যাঁ, আপলোড করুন", onPress: () => void upload(m, true) }]);
  };
  const upload = (m: Meta, consent: boolean) => run(async () => {
    const v = video!, t = await token();
    setProg("সেশন শুরু হচ্ছে…"); const loc = await createUploadSession(t, m, v.size, v.mime, consent, f);
    setProg("আপলোড চলছে… (অ্যাপ খোলা রাখুন)");
    const task = FileSystem.createUploadTask(loc, v.uri, { httpMethod: "PUT", uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT, headers: { "Content-Type": v.mime } }, (p) => setProg(`আপলোড: ${Math.round((p.totalBytesSent / Math.max(1, p.totalBytesExpectedToSend)) * 100)}%`));
    const res: any = await task.uploadAsync(); if (!res || res.status < 200 || res.status > 299) { let j: any = {}; try { j = JSON.parse(res?.body ?? "{}"); } catch { /* */ } throw new Error(apiErr(j, res?.status ?? 0)); }
    const id = JSON.parse(res.body).id as string; let note = "";
    if (thumb) { const tr: any = await FileSystem.uploadAsync(thumbUrl(id), thumb.uri, { httpMethod: "POST", uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT, headers: { Authorization: "Bearer " + (await token()), "Content-Type": thumb.mime } }); note = tr.status >= 200 && tr.status < 300 ? " থাম্বনেইলও দেওয়া হয়েছে।" : " থাম্বনেইল দেওয়া যায়নি (চ্যানেল ভেরিফাই লাগতে পারে)।"; }
    setProg(""); setMsg(`আপলোড সম্পূর্ণ ✅ https://youtu.be/${id}.${note} (প্রক্রিয়াকরণে কিছুক্ষণ লাগতে পারে)`); setCh(null);
  });

  const Tab_ = ({ k, l }: { k: Tab; l: string }) => <TouchableOpacity onPress={() => setTab(k)} style={[s.tab, tab === k && s.tabOn]}><Text style={{ color: tab === k ? "#021018" : "#7df9ff", fontWeight: "700", fontSize: 13 }}>{l}</Text></TouchableOpacity>;
  const Inp = (p: any) => <TextInput placeholderTextColor="#3d6a82" {...p} style={[s.in, p.multiline && { height: 80, textAlignVertical: "top" }]} />;
  const Btn = ({ t, on, c }: { t: string; on: () => void; c?: string }) => <TouchableOpacity disabled={busy} onPress={on} style={[s.btn, c ? { backgroundColor: c } : null, busy && { opacity: 0.5 }]}><Text style={{ color: "#021018", fontWeight: "800" }}>{t}</Text></TouchableOpacity>;

  return (
    <View style={{ flex: 1, backgroundColor: BG, paddingTop: 40 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14 }}><TouchableOpacity onPress={onBack}><Text style={{ color: CY, fontSize: 16 }}>← ফিরুন</Text></TouchableOpacity><Text style={s.h}>YouTube ম্যানেজার</Text></View>
      <View style={{ flexDirection: "row", padding: 8 }}><Tab_ k="link" l="সংযোগ" /><Tab_ k="stats" l="চ্যানেল" /><Tab_ k="upload" l="আপলোড" /><Tab_ k="comments" l="মন্তব্য" /><Tab_ k="ideas" l="আইডিয়া" /></View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14 }} keyboardShouldPersistTaps="handled">
        {msg ? <Text style={s.msg}>{msg}</Text> : null}
        {tab === "link" && <View>
          {tokens ? <><Text style={s.t}>✅ সংযুক্ত{ch ? `: ${ch.title}` : ""}</Text><Btn t="সংযোগ বিচ্ছিন্ন করুন" on={disconnect} c="#ff8a80" /></> : <>
            <Text style={s.t}>এক-বারের সেটআপ (Google Cloud Console):</Text>
            <Text style={s.p}>১) নতুন প্রজেক্ট → "YouTube Data API v3" চালু করুন।{"\n"}২) OAuth consent screen বানান, নিজের Gmail-কে Test user করুন (পরে "In production" করলে ৭ দিনের মেয়াদ-সমস্যা থাকে না)।{"\n"}৩) Credentials → OAuth client ID → ধরন: "TVs and Limited Input devices"।{"\n"}৪) নিচে Client ID ও Secret বসিয়ে "সংযোগ করুন" চাপুন; যে কোড আসবে সেটা google.com/device-এ দিন।</Text>
            <Inp value={creds.clientId} onChangeText={(x: string) => setCreds({ ...creds, clientId: x })} placeholder="Client ID" autoCapitalize="none" />
            <Inp value={creds.clientSecret} onChangeText={(x: string) => setCreds({ ...creds, clientSecret: x })} placeholder="Client Secret" autoCapitalize="none" secureTextEntry />
            <Btn t={busy ? "অপেক্ষা…" : "সংযোগ করুন"} on={connect} />
            {code ? <View style={s.card}><Text style={s.p}>ব্রাউজারে এই ঠিকানায় যান: {code.url}</Text><Text style={{ color: "#fff", fontSize: 32, fontWeight: "900", letterSpacing: 4, textAlign: "center", marginVertical: 8 }}>{code.userCode}</Text><Text style={s.p}>কোডটি বসিয়ে অনুমতি দিন। আমি অপেক্ষা করছি…</Text><Btn t="বাতিল" on={() => { cancel.current = true; setCode(null); setBusy(false); }} c="#ff8a80" /></View> : null}
          </>}
        </View>}
        {tab === "stats" && <View>
          {!tokens ? <Text style={s.p}>আগে "সংযোগ" ট্যাবে সংযুক্ত করুন।</Text> : <>
            <Btn t={busy ? "লোড হচ্ছে…" : "রিফ্রেশ"} on={refreshStats} />
            {ch ? <View style={s.card}><Text style={s.t}>{ch.title}</Text><Text style={s.p}>সাবস্ক্রাইবার: {fmt(ch.subs)}   মোট ভিউ: {fmt(ch.views)}   ভিডিও: {fmt(ch.videos)}</Text><Text style={[s.p, { color: "#ffd479" }]}>Watch time এখানে নেই — YouTube Studio-তে দেখুন (Google-এর device-flow-তে Analytics API চলে না)।</Text></View> : null}
            {vids.length ? <><Text style={s.t}>বিশ্লেষণ</Text>{analyze(vids).map((a, i) => <Text key={i} style={s.p}>• {a}</Text>)}<Text style={[s.t, { marginTop: 10 }]}>সাম্প্রতিক ভিডিও</Text>{vids.map((v) => <View key={v.id} style={s.card}><Text style={s.p}>{v.title}</Text><Text style={{ color: "#7df9ff" }}>👁 {fmt(v.views)}  👍 {fmt(v.likes)}  💬 {fmt(v.comments)}  {v.privacy === "private" ? "🔒" : ""}</Text></View>)}</> : null}
          </>}
        </View>}
        {tab === "upload" && <View>
          {!tokens ? <Text style={s.p}>আগে "সংযোগ" ট্যাবে সংযুক্ত করুন।</Text> : <>
            <Btn t={video ? `🎬 ${video.name} (${(video.size / 1048576).toFixed(1)} MB)` : "🎬 ভিডিও বেছে নিন (গ্যালারি/ফাইল)"} on={pickVideo} />
            <Inp value={topic} onChangeText={setTopic} placeholder="বিষয় (যেমন: চাঁদের বুড়ির গল্প)" /><Btn t="✨ টাইটেল/বিবরণ/ট্যাগ তৈরি (টেমপ্লেট)" on={gen} />
            <Inp value={title} onChangeText={setTitle} placeholder="টাইটেল (≤১০০ অক্ষর)" /><Inp value={desc} onChangeText={setDesc} placeholder="বিবরণ" multiline /><Inp value={tags} onChangeText={setTags} placeholder="ট্যাগ (কমা দিয়ে)" />
            <View style={{ flexDirection: "row", marginVertical: 6 }}>{(["private", "unlisted", "public"] as const).map((p) => <TouchableOpacity key={p} onPress={() => setPrivacy(p)} style={[s.tab, privacy === p && s.tabOn]}><Text style={{ color: privacy === p ? "#021018" : "#7df9ff" }}>{p === "private" ? "প্রাইভেট" : p === "unlisted" ? "আনলিস্টেড" : "পাবলিক"}</Text></TouchableOpacity>)}</View>
            <Inp value={when} onChangeText={setWhen} placeholder="শিডিউল (ঐচ্ছিক): 2026-12-25 18:30 — ফোনের সময়ে" autoCapitalize="none" />
            <View style={s.row}><Text style={s.p}>শর্টস (#Shorts যোগ হবে)</Text><Switch value={shorts} onValueChange={setShorts} /></View>
            <View style={s.row}><Text style={s.p}>শিশুদের জন্য তৈরি</Text><Switch value={kids} onValueChange={setKids} /></View>
            {shorts ? <Text style={[s.p, { color: "#ffd479" }]}>শর্টস হতে ভিডিও ঊর্ধ্বে ৩ মিনিট ও লম্বালম্বি/চৌকো হতে হবে। এই অ্যাপ এখনও ৯:১৬ ভিডিও এক্সপোর্ট করে না, তাই তেমন ভিডিও আলাদা পেতে হবে।</Text> : null}
            <Btn t={thumb ? "🖼 থাম্বনেইল বদলান" : "🖼 থাম্বনেইল ছবি বেছে নিন (PNG/JPG ≤২MB)"} on={pickThumb} />
            <Btn t={busy ? prog || "অপেক্ষা…" : "⬆ আপলোড (অনুমতি চাইব)"} on={askUpload} c="#7dff9a" />
            {prog ? <Text style={s.p}>{prog}</Text> : null}
          </>}
        </View>}
        {tab === "comments" && <View>
          {!tokens ? <Text style={s.p}>আগে সংযুক্ত করুন।</Text> : <>
            <Btn t={busy ? "লোড হচ্ছে…" : "মন্তব্য আনুন"} on={loadComments} /><Text style={s.p}>উত্তরের খসড়া শুধু আপনার দেখার জন্য। আমি নিজে কোনো মন্তব্যের উত্তর পোস্ট করি না।</Text>
            {cms.map((c) => <View key={c.id} style={s.card}><Text style={{ color: "#7df9ff", fontWeight: "700" }}>{c.author}</Text><Text style={s.p}>{c.text}</Text><TextInput value={drafts[c.id] ?? ""} onChangeText={(x) => setDrafts({ ...drafts, [c.id]: x })} multiline style={[s.in, { height: 70, textAlignVertical: "top" }]} /></View>)}
          </>}
        </View>}
        {tab === "ideas" && <View><Text style={s.t}>আজকের ভিডিও আইডিয়া</Text><Text style={s.p}>(টেমপ্লেট থেকে তৈরি, প্রতিদিন নতুন তালিকা — AI-লেখা নয়)</Text>{dailyIdeas(new Date().toISOString().slice(0, 10), 6).map((x, i) => <View key={i} style={s.card}><Text style={s.p}>💡 {x}</Text><TouchableOpacity onPress={() => { setTopic(x.split(" — ")[0]); setTab("upload"); }}><Text style={{ color: CY }}>→ এটা নিয়ে আপলোডের কাজ শুরু</Text></TouchableOpacity></View>)}</View>}
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  h: { color: CY, fontSize: 18, fontWeight: "900", marginLeft: 16 }, t: { color: "#bff3ff", fontWeight: "800", fontSize: 16, marginVertical: 6 }, p: { color: "#9fd8ea", fontSize: 14, lineHeight: 21, marginVertical: 3 },
  msg: { color: "#ffd479", backgroundColor: "#2a2208", padding: 10, borderRadius: 8, marginBottom: 8 }, card: { backgroundColor: "#06223a", borderColor: "#0f5a80", borderWidth: 1, borderRadius: 10, padding: 10, marginVertical: 5 },
  in: { backgroundColor: "#041a2b", color: "#d8f6ff", borderColor: "#0f5a80", borderWidth: 1, borderRadius: 10, padding: 10, marginVertical: 5 }, btn: { backgroundColor: CY, borderRadius: 10, padding: 12, marginVertical: 5, alignItems: "center" },
  tab: { borderColor: "#0f5a80", borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, marginRight: 6 }, tabOn: { backgroundColor: CY }, row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
