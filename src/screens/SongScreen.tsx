// 🎵 গান বানাও: নিজের বাংলা কথা লিখুন → অ্যাপ নিজে সুর ও বাজনা বানায় → পুরুষ/মহিলা কণ্ঠ → শুনুন, WAV সংরক্ষণ/শেয়ার।
// সম্পূর্ণ অফলাইন, কোনো AI/API নয়। কণ্ঠ কম্পিউটার-তৈরি (ফরম্যান্ট-সিন্থেসিস) — রোবটিক শোনাবে।
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { C } from "../lib/theme";
import { SongStyle, Voice, encodeWav, renderSong } from "../song/engine";
import { toBase64 } from "../song/b64";

const SAMPLE = "আমার মনের একতারা বাজে\nপথ হারানো পাখি ঘরে ফিরবে কি\nনদীর ধারে বসে ভাবি সারাবেলা\nমাঝি ভাই নাও ভাসাও ভাটির টানে\n\nআমি যে পথ চেয়ে থাকি\nতুমি আসবে ভেবে আজও জেগে থাকি";
const STYLES: [SongStyle, string][] = [["baul", "🪕 বাউল"], ["folk", "🌾 লোকগীতি"], ["lofi", "🌙 লোফাই"], ["pop", "🎤 পপ"], ["band", "🎸 ব্যান্ড"]];
const LENS: [number, string][] = [[60, "১ মিনিট"], [120, "২ মিনিট"], [180, "৩ মিনিট"], [230, "৪ মিনিট"]];
const Chip = ({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} style={[s.chip, on && s.chipOn]}><Text style={{ color: on ? "#111" : C.text, fontWeight: on ? "800" : "500" }}>{label}</Text></TouchableOpacity>);

export default function SongScreen({ onBack }: { onBack: () => void }) {
  const [lyrics, setLyrics] = useState(SAMPLE), [style, setStyle] = useState<SongStyle>("baul"), [voice, setVoice] = useState<Voice>("male"), [len, setLen] = useState(180), [variant, setVariant] = useState(0);
  const [busy, setBusy] = useState(false), [uri, setUri] = useState<string | null>(null), [secs, setSecs] = useState(0), [playing, setPlaying] = useState(false), [err, setErr] = useState("");
  const snd = useRef<Audio.Sound | null>(null);
  const stop = async () => { try { await snd.current?.unloadAsync(); } catch { /* */ } snd.current = null; setPlaying(false); };
  useEffect(() => () => { snd.current?.unloadAsync().catch(() => {}); }, []);

  const make = (v: number) => {
    if (!lyrics.trim()) return Alert.alert("গানের কথা লিখুন");
    setErr(""); setBusy(true); stop();
    setTimeout(async () => {   // আগে "তৈরি হচ্ছে" দেখাতে দিই (রেন্ডার চলার সময় পর্দা কিছুক্ষণ থেমে থাকতে পারে)
      try {
        const o = renderSong({ lyrics, style, voice, seconds: len, variant: v });
        const dir = (FileSystem.documentDirectory ?? "") + "songs/"; await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
        if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});   // আগের কাজ-চলা ফাইল (আমার তৈরি) মুছে জায়গা বাঁচাই
        const path = dir + "song_" + Date.now().toString(36) + ".wav";
        await FileSystem.writeAsStringAsync(path, toBase64(encodeWav(o.pcm)), { encoding: FileSystem.EncodingType.Base64 });
        setUri(path); setSecs(o.seconds);
      } catch (e: any) { setErr(String(e?.message ?? e)); } finally { setBusy(false); }
    }, 60);
  };
  const play = async () => {
    if (!uri) return; if (playing) return stop();
    try { const { sound } = await Audio.Sound.createAsync({ uri }, { shouldPlay: true }); snd.current = sound; setPlaying(true);
      sound.setOnPlaybackStatusUpdate((st: any) => { if (st.didJustFinish) { setPlaying(false); sound.unloadAsync().catch(() => {}); snd.current = null; } }); }
    catch (e: any) { setErr("চালানো যায়নি: " + String(e?.message ?? e)); }
  };
  const share = async () => { try { if (uri && (await Sharing.isAvailableAsync())) await Sharing.shareAsync(uri, { mimeType: "audio/wav", dialogTitle: "গান সংরক্ষণ/শেয়ার" }); } catch (e: any) { Alert.alert("ত্রুটি", String(e?.message ?? e)); } };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: 44 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16 }}>
        <TouchableOpacity onPress={() => { stop(); onBack(); }}><Text style={{ color: C.text, fontSize: 16 }}>← ফিরুন</Text></TouchableOpacity>
        <Text style={[s.h, { marginLeft: 14, marginTop: 0 }]}>🎵 গান বানাও</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <Text style={{ color: C.dim, fontSize: 12 }}>নিজের বাংলা কথা লিখুন (স্তবক আলাদা করতে একটি ফাঁকা লাইন)। অ্যাপ নিজে সুর ও বাজনা বানাবে — অফলাইন, বিনামূল্যে। কণ্ঠ কম্পিউটার-তৈরি, তাই রোবটিক শোনাবে ও উচ্চারণ আনুমানিক।</Text>
        <TextInput value={lyrics} onChangeText={setLyrics} multiline placeholder="গানের কথা…" placeholderTextColor={C.dim} style={s.input} />
        <Text style={s.h}>স্টাইল</Text><View style={s.row}>{STYLES.map(([k, l]) => <Chip key={k} on={style === k} label={l} onPress={() => setStyle(k)} />)}</View>
        <Text style={s.h}>কণ্ঠ</Text><View style={s.row}><Chip on={voice === "male"} label="👨 পুরুষ" onPress={() => setVoice("male")} /><Chip on={voice === "female"} label="👩 মহিলা" onPress={() => setVoice("female")} /></View>
        <Text style={s.h}>গানের দৈর্ঘ্য (আনুমানিক)</Text><View style={s.row}>{LENS.map(([v, l]) => <Chip key={v} on={len === v} label={l} onPress={() => setLen(v)} />)}</View>
        <TouchableOpacity onPress={() => make(variant)} disabled={busy} style={[s.big, busy && { opacity: 0.5 }]}><Text style={{ color: "#111", fontWeight: "800" }}>🎵 গান বানাও</Text></TouchableOpacity>
        {busy ? <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}><ActivityIndicator color={C.accent} /><Text style={{ color: C.dim, marginLeft: 8, flex: 1 }}>গান তৈরি হচ্ছে… ৩–৪ মিনিটের গানে কয়েক সেকেন্ড থেকে আধ মিনিট লাগতে পারে; পর্দা একটু থেমে থাকতে পারে।</Text></View> : null}
        {err ? <Text style={{ color: C.danger, marginTop: 10 }}>{err}</Text> : null}
        {uri && !busy ? <View style={{ marginTop: 14 }}>
          <Text style={{ color: C.text, fontWeight: "700" }}>তৈরি: {Math.floor(secs / 60)} মিনিট {Math.round(secs % 60)} সেকেন্ড</Text>
          <View style={{ flexDirection: "row", marginTop: 8, flexWrap: "wrap" }}>
            <TouchableOpacity onPress={play} style={s.btn}><Text style={s.btnT}>{playing ? "⏸ থামান" : "▶ শুনুন"}</Text></TouchableOpacity>
            <TouchableOpacity onPress={share} style={[s.btn, { marginLeft: 8 }]}><Text style={s.btnT}>💾 WAV সংরক্ষণ/শেয়ার</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => { const v = variant + 1; setVariant(v); make(v); }} style={[s.btn, { marginLeft: 8, backgroundColor: C.panel2 }]}><Text style={{ color: C.text, fontWeight: "700" }}>🔀 নতুন সুর</Text></TouchableOpacity>
          </View>
          <Text style={{ color: C.dim, fontSize: 12, marginTop: 6 }}>নতুন গান বানালে আগের কাজ-চলা ফাইল মুছে যায়; রাখতে চাইলে আগে "সংরক্ষণ/শেয়ার" করে নিন।</Text>
        </View> : null}
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  h: { color: C.text, fontWeight: "700", marginTop: 16, marginBottom: 6, fontSize: 15 },
  row: { flexDirection: "row", flexWrap: "wrap", marginTop: 4 },
  input: { backgroundColor: C.panel2, color: C.text, borderRadius: 10, padding: 12, marginTop: 10, minHeight: 150, textAlignVertical: "top", fontSize: 15 },
  chip: { backgroundColor: C.panel2, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8, marginRight: 8, marginBottom: 8 }, chipOn: { backgroundColor: C.accent },
  big: { backgroundColor: C.accent, borderRadius: 12, padding: 14, alignItems: "center", marginTop: 14 },
  btn: { backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 6 }, btnT: { color: "#111", fontWeight: "800" },
});
