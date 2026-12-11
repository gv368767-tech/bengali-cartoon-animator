// JARVIS অ্যাপ-সেবা: স্বাস্থ্য-পরীক্ষা, ব্যাকআপ/পুনরুদ্ধার, পরিবর্তনের অনুরোধ, আপডেট-পরীক্ষা, ইতিহাস।
// নিয়ম: অ্যাপ নিজের কোড বদলায় না, APK ইনস্টল করে না; পুনরুদ্ধার/মোছা/শেয়ার/লিংক-খোলা প্রতিবার আপনার অনুমতি নিয়ে।
import React, { useCallback, useEffect, useState } from "react";
import { Alert, Linking, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { C } from "../lib/theme";
import { APP_INFO, ROOT, expoFs } from "../selfdev/runtime";
import { Change, HealthReport, HistEntry, Manifest, UpdateCheck, checkUpdate, createBackup, deleteBackup, getCrashes, getHistory, listBackups, listChanges, parseReleases, planChange, restoreBackup, runHealth, saveChange, toIssueMarkdown, transition, verifyBackup, Crash } from "../selfdev/core";

const REPO = "gv368767-tech/bengali-cartoon-animator";
const TABS = [["h", "🩺 স্বাস্থ্য"], ["b", "💾 ব্যাকআপ"], ["c", "📝 অনুরোধ"], ["u", "⬆ আপডেট"], ["i", "📜 ইতিহাস"]] as const;
const COL = { ok: "#6bdc8b", warn: "#ffd54a", fail: "#ff6b6b", info: "#9aa1b2" } as const;
const fmt = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const ask = (title: string, msg: string, yes: () => void) => Alert.alert(title, msg, [{ text: "না", style: "cancel" }, { text: "হ্যাঁ, অনুমতি দিচ্ছি", onPress: yes }]);

const Btn = ({ label, onPress, color, disabled }: { label: string; onPress: () => void; color?: string; disabled?: boolean }) => (
  <TouchableOpacity disabled={disabled} onPress={onPress} style={[s.btn, color ? { backgroundColor: color } : null, disabled ? { opacity: 0.4 } : null]}><Text style={{ color: "#111", fontWeight: "800" }}>{label}</Text></TouchableOpacity>
);

export default function SelfDevScreen({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("h"), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const [health, setHealth] = useState<HealthReport | null>(null), [backups, setBackups] = useState<Manifest[]>([]), [changes, setChanges] = useState<Change[]>([]), [hist, setHist] = useState<HistEntry[]>([]), [crashes, setCrashes] = useState<Crash[]>([]);
  const [title, setTitle] = useState(""), [desc, setDesc] = useState(""), [draft, setDraft] = useState<Change | null>(null), [upd, setUpd] = useState<UpdateCheck | null>(null);
  const run = async (f: () => Promise<void>) => { setBusy(true); setMsg(""); try { await f(); } catch (e: any) { setMsg("✗ " + String(e?.message ?? e)); } setBusy(false); };
  const reload = useCallback(async () => { setBackups(await listBackups(expoFs, ROOT)); setChanges(await listChanges(expoFs, ROOT)); setHist((await getHistory(expoFs, ROOT)).slice(0, 60)); setCrashes((await getCrashes(expoFs, ROOT)).slice(0, 5)); }, []);
  useEffect(() => { void reload(); }, [reload]);

  const doHealth = () => run(async () => { setHealth(await runHealth(expoFs, ROOT, APP_INFO)); await reload(); });
  const doBackup = () => run(async () => { const m = await createBackup(expoFs, ROOT, APP_INFO, "manual"); setMsg(`✓ ব্যাকআপ তৈরি ও যাচাই হয়েছে: ${m.files.length}টি ফাইল`); await reload(); });
  const doVerify = (id: string) => run(async () => { const v = await verifyBackup(expoFs, ROOT, id); setMsg(v.ok ? `✓ ব্যাকআপ ঠিক আছে (${v.files}টি ফাইল, SHA-256 মিলেছে)` : "✗ ব্যাকআপ নষ্ট: " + v.problems.slice(0, 3).join("; ")); });
  const doRestore = (m: Manifest) => ask("পুনরুদ্ধার", `${fmt(m.time)}-এর ব্যাকআপ থেকে ${m.files.length}টি ফাইল ফেরাব। আগে আপনার বর্তমান অবস্থার আলাদা ব্যাকআপ নেব, ব্যর্থ হলে নিজে আগের অবস্থায় ফিরব। ব্যাকআপে নেই এমন ফাইল মুছব না। এগোব?`, () => run(async () => {
    const r = await restoreBackup(expoFs, ROOT, APP_INFO, m.id, true); setMsg(r.ok ? `✓ ${r.restored}টি ফাইল ফিরেছে (আগের অবস্থার ব্যাকআপ: ${r.safetyBackup})` : `✗ পুনরুদ্ধার হয়নি${r.rolledBack ? " (আগের অবস্থায় ফেরা হয়েছে)" : ""}: ${r.problems.slice(0, 2).join("; ")}`); await reload(); }));
  const doDelBackup = (m: Manifest) => ask("ব্যাকআপ মোছা", `${fmt(m.time)}-এর ব্যাকআপ মুছে ফেলব? আপনার প্রজেক্ট মুছবে না, শুধু এই ব্যাকআপ-কপি।`, () => run(async () => { await deleteBackup(expoFs, ROOT, m.id, true); await reload(); }));

  const doPlan = () => { if (title.trim().length < 3) { setMsg("✗ অনুরোধের একটি শিরোনাম লিখুন"); return; } setDraft(planChange(title, desc)); setMsg(""); };
  const doSaveDraft = () => run(async () => { if (!draft) return; await saveChange(expoFs, ROOT, draft); setDraft(null); setTitle(""); setDesc(""); await reload(); setMsg("✓ অনুরোধ সংরক্ষিত (অবস্থা: প্রস্তাবিত)। কোড বদলাতে আপনার অনুমোদন লাগবে।"); });
  const doApprove = (c: Change) => ask("অনুমোদন", `"${c.title}" কাজটির পরিকল্পনা অনুমোদন করছেন? এতে এখনই অ্যাপের কিছু বদলায় না। অনুমোদিত অনুরোধ নিয়ে ডেভেলপমেন্ট-সেশনে ব্যাকআপ, কোড, টেস্ট ও বিল্ড হবে।`, () => run(async () => { await saveChange(expoFs, ROOT, transition(c, "approved", true)); await reload(); }));
  const doReject = (c: Change) => run(async () => { await saveChange(expoFs, ROOT, transition(c, "rejected", true)); await reload(); });
  const doShare = (c: Change) => ask("শেয়ার", "এই অনুরোধের লেখা (শিরোনাম, ঝুঁকি, টেস্ট-তালিকা) শেয়ার-মেনুতে খুলব। আপনি যে অ্যাপ বাছবেন শুধু সেখানে যাবে।", () => { void Share.share({ message: toIssueMarkdown(c) }); });

  const doCheckUpdate = () => run(async () => {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, { headers: { Accept: "application/vnd.github+json" } }); if (!r.ok) throw new Error("GitHub থেকে রিলিজ-তালিকা পাওয়া যায়নি (HTTP " + r.status + ")। ইন্টারনেট দেখুন।");
    const u = checkUpdate(parseReleases(await r.json()), APP_INFO); setUpd(u); setMsg(""); await (await import("../selfdev/core")).addHistory(expoFs, ROOT, { kind: "update", status: "info", title: "আপডেট-পরীক্ষা", detail: u.message }); await reload(); });
  const openApk = (url: string, label: string) => ask("ডাউনলোড-লিংক খুলব?", `${label} ব্রাউজারে খুলব। ইনস্টল আপনি নিজে চাপবেন। Android আগের সইয়ের সঙ্গে না মিললে নিজেই ইনস্টল আটকাবে। আমি নিজে ইনস্টল করি না। আগে একটি ব্যাকআপ নেওয়া ভালো।`, () => { void Linking.openURL(url); });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={s.top}><TouchableOpacity onPress={onBack}><Text style={{ color: C.text, fontSize: 18 }}>← ফিরুন</Text></TouchableOpacity><Text style={{ color: C.text, fontWeight: "800", fontSize: 17 }}>🛠 অ্যাপ-সেবা</Text><View style={{ width: 60 }} /></View>
      <View style={s.tabs}>{TABS.map(([k, l]) => <TouchableOpacity key={k} onPress={() => setTab(k)} style={[s.tab, tab === k && { borderBottomColor: C.accent }]}><Text style={{ color: tab === k ? C.accent : C.dim, fontWeight: "800", fontSize: 12 }}>{l}</Text></TouchableOpacity>)}</View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }}>
        <Text style={s.dim}>সংস্করণ {APP_INFO.version} · versionCode {APP_INFO.versionCode} · {APP_INFO.packageName}</Text>
        {busy ? <Text style={s.dim}>কাজ চলছে…</Text> : null}{msg ? <Text style={{ color: msg.startsWith("✗") ? COL.fail : COL.ok, marginVertical: 6 }}>{msg}</Text> : null}

        {tab === "h" ? <>
          <Btn label="🩺 স্বাস্থ্য-পরীক্ষা চালান" onPress={doHealth} disabled={busy} />
          {health ? <View style={s.card}><Text style={s.dim}>{fmt(health.time)} · ঠিক {health.ok}, সতর্কতা {health.warn}, ব্যর্থ {health.fail}</Text>
            {health.items.map((i) => <View key={i.id} style={{ marginTop: 8 }}><Text style={{ color: COL[i.status], fontWeight: "800" }}>{i.status === "ok" ? "✓" : i.status === "warn" ? "⚠" : "✗"} {i.label}</Text><Text style={s.dim}>{i.detail}</Text></View>)}</View> : null}
          {crashes.length ? <View style={s.card}><Text style={{ color: COL.warn, fontWeight: "800" }}>সাম্প্রতিক ক্র্যাশ-লগ</Text>{crashes.map((c, i) => <Text key={i} style={s.dim}>{fmt(c.time)} · v{c.version} · {c.message.slice(0, 140)}</Text>)}</View> : null}
          <View style={s.card}><Text style={s.dim}>এটা শুধু ফাইল-স্বাস্থ্য, ফাইলের গঠন ও লগ দেখে সমস্যা ধরে। অ্যাপের সোর্স-কোড পড়ে বাগ খোঁজা এখানে হয় না, সেটা ডেভেলপমেন্ট-সেশনে হয়।</Text></View>
        </> : null}

        {tab === "b" ? <>
          <Btn label="💾 এখনই ব্যাকআপ নিন (প্রজেক্ট + নিজের ছবির চরিত্র)" onPress={doBackup} disabled={busy} />
          <Text style={s.dim}>ইউটিউব লগইন-তথ্য ব্যাকআপে যায় না। প্রতিটি ফাইলের SHA-256 রেখে যাচাই হয়।</Text>
          {backups.length === 0 ? <Text style={s.dim}>এখনও কোনো ব্যাকআপ নেই।</Text> : backups.map((m) => (
            <View key={m.id} style={s.card}><Text style={{ color: C.text, fontWeight: "800" }}>{fmt(m.time)} · {m.kind === "manual" ? "হাতে" : m.kind === "pre-restore" ? "পুনরুদ্ধারের আগে" : "আপডেটের আগে"}</Text><Text style={s.dim}>{m.files.length}টি ফাইল · v{m.app.version} ({m.app.versionCode})</Text>
              <View style={s.row}><Btn label="যাচাই" onPress={() => doVerify(m.id)} disabled={busy} color={C.teal} /><Btn label="পুনরুদ্ধার" onPress={() => doRestore(m)} disabled={busy} /><Btn label="মুছুন" onPress={() => doDelBackup(m)} disabled={busy} color={C.danger} /></View></View>))}
        </> : null}

        {tab === "c" ? <>
          <Text style={s.h}>নতুন পরিবর্তনের অনুরোধ</Text>
          <TextInput value={title} onChangeText={setTitle} placeholder="শিরোনাম (যেমন: ৩D-তে দৌড় যোগ)" placeholderTextColor={C.dim} style={s.input} />
          <TextInput value={desc} onChangeText={setDesc} placeholder="কী চান, বিস্তারিত লিখুন" placeholderTextColor={C.dim} style={[s.input, { height: 90 }]} multiline />
          <Btn label="📋 পরিকল্পনা বানান (নিয়ম-ভিত্তিক, AI নয়)" onPress={doPlan} />
          {draft ? <View style={s.card}><Text style={{ color: C.text, fontWeight: "800" }}>{draft.title}</Text><Text style={s.dim}>প্রভাবিত অংশ: {draft.area.join(", ")}</Text><Text style={s.dim}>ঝুঁকি:{"\n"}{draft.risks.map((x) => "• " + x).join("\n")}</Text><Text style={s.dim}>পরীক্ষা:{"\n"}{draft.tests.map((x) => "• " + x).join("\n")}</Text><Btn label="সংরক্ষণ করুন (প্রস্তাবিত)" onPress={doSaveDraft} color={C.teal} /></View> : null}
          <Text style={s.h}>অনুরোধের তালিকা</Text>
          {changes.length === 0 ? <Text style={s.dim}>এখনও নেই।</Text> : changes.map((c) => (
            <View key={c.id} style={s.card}><Text style={{ color: C.text, fontWeight: "800" }}>{c.title}</Text><Text style={s.dim}>অবস্থা: {c.status} · {fmt(c.time)} · {c.area.join(", ")}</Text>
              <View style={s.row}>{c.status === "proposed" ? <><Btn label="✅ অনুমোদন" onPress={() => doApprove(c)} /><Btn label="বাতিল" onPress={() => doReject(c)} color={C.danger} /></> : null}<Btn label="শেয়ার" onPress={() => doShare(c)} color={C.teal} /></View></View>))}
          <View style={s.card}><Text style={s.dim}>সৎ কথা: অ্যাপ ফোনে নিজের সোর্স-কোড বদলাতে, বিল্ড করতে বা নিজেকে আপডেট করতে পারে না। অনুমোদিত অনুরোধ নিয়ে ডেভেলপমেন্ট-সেশনে (এই চ্যাটে) ব্যাকআপ, কোড, টেস্ট ও GitHub-এ বিল্ড হয়, তারপর নতুন APK আসে।</Text></View>
        </> : null}

        {tab === "u" ? <>
          <Btn label="⬆ নতুন সংস্করণ আছে কি দেখুন (ইন্টারনেট লাগবে)" onPress={doCheckUpdate} disabled={busy} />
          {upd ? <View style={s.card}><Text style={{ color: upd.state === "newer" ? COL.warn : COL.ok, fontWeight: "800" }}>{upd.message}</Text>
            {upd.latest ? <Text style={s.dim}>সর্বশেষ: {upd.latest.tag} · সংস্করণ {upd.latest.versionName ?? "অজানা"} · versionCode {upd.latest.versionCode ?? "অজানা"}</Text> : null}
            {upd.certOk === true ? <Text style={s.dim}>রিলিজ-নোটের সই-চিহ্ন (SHA-1) আপনার অ্যাপের পিন-করা চিহ্নের সঙ্গে মিলেছে। এটা শুধু লেখা, প্রমাণ নয়। আসল যাচাই Android নিজে করে।</Text> : upd.certOk === false ? <Text style={{ color: COL.fail }}>⚠ রিলিজ-নোটের সই-চিহ্ন আপনার অ্যাপের চিহ্নের সঙ্গে মেলেনি। ডাউনলোড করবেন না।</Text> : null}
            {upd.latest && upd.state === "newer" && upd.certOk !== false ? <Btn label="নতুন APK-র লিংক খুলুন" onPress={() => openApk(upd.latest!.url, upd.latest!.tag)} /> : null}
            {upd.previous ? <Btn label={`আগের সংস্করণ (${upd.previous.tag}) — রোলব্যাক-লিংক`} onPress={() => openApk(upd.previous!.url, upd.previous!.tag)} color={C.danger} /> : null}
          </View> : null}
          <View style={s.card}><Text style={s.dim}>আপডেটের নিয়ম: ১) আগে "ব্যাকআপ" ট্যাবে ব্যাকআপ নিন। ২) APK ডাউনলোড করে নিজে ইনস্টল চাপুন। একই প্যাকেজ ও একই সইয়ের APK হলে আপনার প্রজেক্ট ও ডেটা থাকে। ৩) কিছু ভাঙলে আগের APK ইনস্টল করুন ও ব্যাকআপ থেকে পুনরুদ্ধার করুন। Android সাধারণত পুরোনো সংস্করণ সরাসরি বসাতে দেয় না। না নিলে অ্যাপ মুছে আগের APK দিতে হতে পারে, তাই ব্যাকআপ আগে নিন।</Text></View>
        </> : null}

        {tab === "i" ? <>{hist.length === 0 ? <Text style={s.dim}>ইতিহাস খালি।</Text> : hist.map((h) => <View key={h.id} style={s.card}><Text style={{ color: COL[h.status], fontWeight: "800" }}>{h.title}</Text><Text style={s.dim}>{fmt(h.time)} · {h.kind}</Text><Text style={s.dim}>{h.detail}</Text></View>)}</> : null}
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingTop: 44, paddingBottom: 10, backgroundColor: C.panel },
  tabs: { flexDirection: "row", backgroundColor: C.panel }, tab: { flex: 1, alignItems: "center", paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: "transparent" },
  dim: { color: C.dim, fontSize: 12, marginVertical: 4, lineHeight: 18 }, h: { color: C.text, fontWeight: "800", fontSize: 15, marginTop: 14, marginBottom: 6 },
  btn: { backgroundColor: C.accent, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 12, alignItems: "center", marginVertical: 6 }, row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  card: { backgroundColor: C.panel, borderRadius: 12, padding: 12, marginVertical: 6 }, input: { backgroundColor: C.panel2, color: C.text, borderRadius: 10, padding: 10, marginVertical: 6, textAlignVertical: "top" },
});
