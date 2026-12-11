import React, { useCallback, useEffect, useState } from "react";
import { Alert, FlatList, Image, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Meta, deleteMovie, listMovies, loadMovie } from "../lib/storage";
import { Movie, newMovie } from "../lib/scene";
import { TOTAL_ASSETS } from "../art/registry";
import { C } from "../lib/theme";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { packProject, unpackProject } from "../lib/projectFile";

export default function HomeScreen({ onOpen, onLibrary, onDemo, onVideo, onStory, onHandDraw, onJarvis, onYouTube, onRigLab, on3D, onSelfDev }: { onOpen: (m: Movie) => void; onLibrary: () => void; onDemo: () => void; onVideo?: () => void; onStory?: () => void; onHandDraw?: () => void; onJarvis?: () => void; onYouTube?: () => void; onRigLab?: () => void; on3D?: () => void; onSelfDev?: () => void }) {
  const [list, setList] = useState<Meta[]>([]);
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const HP = (FileSystem.documentDirectory ?? "") + "home_hidden.json";
  useEffect(() => { FileSystem.readAsStringAsync(HP).then((t) => { try { setHidden(JSON.parse(t) ?? {}); } catch { /* নষ্ট হলে কিছু লুকানো নেই */ } }).catch(() => {}); }, [HP]);
  const saveHidden = (h: Record<string, boolean>) => { setHidden(h); FileSystem.writeAsStringAsync(HP, JSON.stringify(h)).catch(() => {}); };
  const hideBtn = (k: string, label: string) => Alert.alert("বোতাম লুকাবেন?", `"${label}" বোতামটি হোম থেকে সরিয়ে রাখব। কোনো ফাইল বা প্রজেক্ট মুছবে না, আর যেকোনো সময় নিচের "লুকানো বোতাম ফেরান" দিয়ে ফেরাতে পারবেন। মনে রাখুন, এতে অ্যাপের আকার (MB) কমবে না।`, [{ text: "না", style: "cancel" }, { text: "হ্যাঁ, লুকান", onPress: () => saveHidden({ ...hidden, [k]: true }) }]);
  const restoreBtns = () => saveHidden({});
  const [name, setName] = useState("");
  const refresh = useCallback(() => { listMovies().then(setList).catch(() => setList([])); }, []);
  useEffect(refresh, [refresh]);
  const open = async (id: string) => { try { onOpen(await loadMovie(id)); } catch (e: any) { Alert.alert("খোলা যায়নি", String(e?.message ?? e)); } };
  const exportProj = async (id: string) => {
    try {
      const m = await loadMovie(id); const safe = m.name.replace(/[^\p{L}\p{N}_-]+/gu, "_") || "project";
      const uri = (FileSystem.cacheDirectory ?? "") + safe + ".bcsproj"; await FileSystem.writeAsStringAsync(uri, packProject(m));
      if (!(await Sharing.isAvailableAsync())) throw new Error("শেয়ার করার সুবিধা নেই");
      await Sharing.shareAsync(uri, { mimeType: "application/octet-stream", dialogTitle: "প্রজেক্ট এক্সপোর্ট (.bcsproj)" });
    } catch (e: any) { Alert.alert("এক্সপোর্ট হয়নি", String(e?.message ?? e)); }
  };
  const create = () => onOpen(newMovie(name.trim() || "আমার কার্টুন"));
  return (
    <View style={s.root}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Image source={require("../../assets/logo.png")} style={{ width: 64, height: 64, marginRight: 12 }} />
        <Text style={[s.h1, { flex: 1 }]}>Bengali Cartoon Studio</Text>
      </View>
      <Text style={s.sub}>আঁকতে হবে না — তৈরি {TOTAL_ASSETS}টি কার্টুন দিয়ে ভিডিও বানান</Text>
      <View style={s.new}>
        <TextInput value={name} onChangeText={setName} placeholder="নতুন ভিডিওর নাম" placeholderTextColor={C.dim} style={s.input} />
        <TouchableOpacity style={s.btn} onPress={create}><Text style={s.btnTxt}>＋ নতুন</Text></TouchableOpacity>
      </View>
      {onJarvis ? <TouchableOpacity onPress={onJarvis} style={[s.lib, { backgroundColor: "#04283d", borderColor: "#19d3ff", borderWidth: 1 }]}><Text style={{ color: "#7df9ff", fontWeight: "900", letterSpacing: 1 }}>🎙️ J.A.R.V.I.S — ভয়েসে নির্দেশ দিন</Text></TouchableOpacity> : null}
      {onYouTube ? <TouchableOpacity onPress={onYouTube} style={[s.lib, { backgroundColor: "#3a0a0a", borderColor: "#ff4e45", borderWidth: 1 }]}><Text style={{ color: "#ffb4ae", fontWeight: "900" }}>▶️ YouTube ম্যানেজার</Text></TouchableOpacity> : null}
      {onStory ? <TouchableOpacity onPress={onStory} style={[s.lib, { backgroundColor: "#3b2d1d" }]}><Text style={{ color: C.text, fontWeight: "800" }}>🎬 গল্প লিখুন → সম্পূর্ণ কার্টুন ভিডিও তৈরি করুন</Text></TouchableOpacity> : null}
      {onRigLab ? <TouchableOpacity onPress={onRigLab} style={[s.lib, { backgroundColor: "#12303a", borderColor: "#00e5ff", borderWidth: 1 }]}><Text style={{ color: "#aef4ff", fontWeight: "800" }}>🦴 Rig পরীক্ষা (PNG → হাড়-জয়েন্ট, আলাদা অংশ)</Text></TouchableOpacity> : null}
      {on3D ? <TouchableOpacity onPress={on3D} style={[s.lib, { backgroundColor: "#2a1f3a", borderColor: "#b388ff", borderWidth: 1 }]}><Text style={{ color: "#e0ccff", fontWeight: "800" }}>🧊 PNG → 3D চরিত্র</Text></TouchableOpacity> : null}
      {onHandDraw ? <TouchableOpacity onPress={onHandDraw} style={[s.lib, { backgroundColor: "#3b1d2d" }]}><Text style={{ color: C.text, fontWeight: "800" }}>✍️ হাতে আঁকা ভিডিও (ছবি → কলম দিয়ে আঁকা MP4)</Text></TouchableOpacity> : null}
      {!hidden.lib ? <View style={s.hrow}><View style={{ flex: 1 }}><TouchableOpacity onPress={onLibrary} style={s.lib}><Text style={{ color: C.text, fontWeight: "700" }}>📚 অ্যাসেট লাইব্রেরি দেখুন ({TOTAL_ASSETS}টি)</Text></TouchableOpacity></View><TouchableOpacity onPress={() => hideBtn("lib", "অ্যাসেট লাইব্রেরি")} style={s.hdel}><Text style={{ fontSize: 18 }}>🗑</Text></TouchableOpacity></View> : null}
      {!hidden.demo ? <View style={s.hrow}><View style={{ flex: 1 }}><TouchableOpacity onPress={onDemo} style={[s.lib, { backgroundColor: "#1d3b37" }]}><Text style={{ color: C.text, fontWeight: "700" }}>🎭 অ্যানিমেশন ডেমো — ৩০টি অ্যানিমেশন চালিয়ে দেখুন</Text></TouchableOpacity></View><TouchableOpacity onPress={() => hideBtn("demo", "অ্যানিমেশন ডেমো")} style={s.hdel}><Text style={{ fontSize: 18 }}>🗑</Text></TouchableOpacity></View> : null}
      {onVideo && !hidden.vid ? <View style={s.hrow}><View style={{ flex: 1 }}><TouchableOpacity onPress={onVideo} style={[s.lib, { backgroundColor: "#2d1d3b" }]}><Text style={{ color: C.text, fontWeight: "700" }}>🎥 ভিডিও থেকে কার্টুন (পরীক্ষামূলক)</Text></TouchableOpacity></View><TouchableOpacity onPress={() => hideBtn("vid", "ভিডিও থেকে কার্টুন")} style={s.hdel}><Text style={{ fontSize: 18 }}>🗑</Text></TouchableOpacity></View> : null}
      {Object.values(hidden).some(Boolean) ? <TouchableOpacity onPress={restoreBtns} style={{ paddingVertical: 8 }}><Text style={{ color: C.dim, textAlign: "center" }}>↩ লুকানো বোতাম ফেরান ({Object.values(hidden).filter(Boolean).length}টি)</Text></TouchableOpacity> : null}
      <Text style={s.h2}>সেভ করা প্রজেক্ট</Text>
      <FlatList data={list} keyExtractor={(m) => m.id} ListEmptyComponent={<Text style={{ color: C.dim }}>এখনও কোনো প্রজেক্ট নেই।</Text>}
        renderItem={({ item }) => (
          <TouchableOpacity style={s.item} onPress={() => open(item.id)}>
            <View style={{ flex: 1 }}><Text style={{ color: C.text, fontWeight: "700", fontSize: 16 }}>{item.name}</Text>
              <Text style={{ color: C.dim, fontSize: 12 }}>{item.scenes}টি দৃশ্য · {new Date(item.updatedAt).toLocaleString()}</Text></View>
            <TouchableOpacity onPress={() => exportProj(item.id)} style={{ marginRight: 14 }}><Text style={{ fontSize: 20 }}>📤</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => Alert.alert("মুছবেন?", item.name, [{ text: "না" }, { text: "মুছুন", style: "destructive", onPress: () => deleteMovie(item.id).then(refresh) }])}><Text style={{ fontSize: 20 }}>🗑</Text></TouchableOpacity>
          </TouchableOpacity>)} />
    </View>
  );
}
const s = StyleSheet.create({
  hrow: { flexDirection: "row", alignItems: "center", gap: 8 }, hdel: { width: 44, height: 44, borderRadius: 12, backgroundColor: "#3a1418", alignItems: "center", justifyContent: "center" },
  root: { flex: 1, backgroundColor: C.bg, padding: 16, paddingTop: 48 },
  h1: { color: C.text, fontSize: 24, fontWeight: "800" }, sub: { color: C.dim, marginTop: 4, marginBottom: 16 }, h2: { color: C.text, fontWeight: "700", marginTop: 18, marginBottom: 8 },
  new: { flexDirection: "row" }, input: { flex: 1, backgroundColor: C.panel2, color: C.text, borderRadius: 10, padding: 12, marginRight: 8 },
  btn: { backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 18, justifyContent: "center" }, btnTxt: { color: "#111", fontWeight: "800" },
  lib: { backgroundColor: C.panel, padding: 14, borderRadius: 12, marginTop: 12 },
  item: { flexDirection: "row", alignItems: "center", backgroundColor: C.panel, padding: 14, borderRadius: 12, marginBottom: 8 },
});
