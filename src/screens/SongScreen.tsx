// 🎵 গান বানাও: নিজের বাংলা কথা লিখুন → অ্যাপ নিজে সুর ও বাজনা বানায় → পুরুষ/মহিলা কণ্ঠ → শুনুন, WAV সংরক্ষণ/শেয়ার।
// সম্পূর্ণ অফলাইন, কোনো AI/API নয়। কণ্ঠ কম্পিউটার-তৈরি (ফরম্যান্ট-সিন্থেসিস) — রোবটিক শোনাবে।
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { C } from "../lib/theme";
import { SongStyle, Voice, encodeWav, renderSong } from "../song/engine";
import { fromBase64, toBase64 } from "../song/b64";
import { mixLines, mixVoiceFiles, parseWav, voicesSeconds } from "../song/speech";
import * as DocumentPicker from "expo-document-picker";
import { STYLES as STYLE_DEFS } from "../song/engine";
import StudioExportMod from "../../modules/studio-export";
import { ELEVEN_VOICES, elevenLinePcm } from "../song/eleven";
const KEYFILE = (FileSystem.documentDirectory ?? "") + "eleven_cfg.json";
const ask = (msg: string) => new Promise<boolean>((res) => Alert.alert("খরচের অনুমতি", msg, [{ text: "না", style: "cancel", onPress: () => res(false) }, { text: "হ্যাঁ, চালাও", onPress: () => res(true) }]));
import { makeVoice } from "../lib/audioFiles";

const SAMPLE = "আমার মনের একতারা বাজে\nপথ হারানো পাখি ঘরে ফিরবে কি\nনদীর ধারে বসে ভাবি সারাবেলা\nমাঝি ভাই নাও ভাসাও ভাটির টানে\n\nআমি যে পথ চেয়ে থাকি\nতুমি আসবে ভেবে আজও জেগে থাকি";
const STYLES: [SongStyle, string][] = [["baul", "🪕 বাউল"], ["folk", "🌾 লোকগীতি"], ["lofi", "🌙 লোফাই"], ["pop", "🎤 পপ"], ["band", "🎸 ব্যান্ড"]];
const LENS: [number, string][] = [[60, "১ মিনিট"], [120, "২ মিনিট"], [180, "৩ মিনিট"], [230, "৪ মিনিট"]];
const Chip = ({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} style={[s.chip, on && s.chipOn]}><Text style={{ color: on ? "#111" : C.text, fontWeight: on ? "800" : "500" }}>{label}</Text></TouchableOpacity>);

export default function SongScreen({ onBack }: { onBack: () => void }) {
  const [lyrics, setLyrics] = useState(SAMPLE), [style, setStyle] = useState<SongStyle>("baul"), [voice, setVoice] = useState<Voice>("male"), [len, setLen] = useState(180), [variant, setVariant] = useState(0), [src, setSrc] = useState<"phone" | "synth" | "file" | "eleven">("phone"), [ekey, setEkey] = useState(""), [evoice, setEvoice] = useState(""), [files, setFiles] = useState<{ name: string; uri: string }[]>([]), [prog, setProg] = useState(""), [note, setNote] = useState("");
  const [busy, setBusy] = useState(false), [uri, setUri] = useState<string | null>(null), [secs, setSecs] = useState(0), [playing, setPlaying] = useState(false), [err, setErr] = useState("");
  const snd = useRef<Audio.Sound | null>(null);
  const stop = async () => { try { await snd.current?.unloadAsync(); } catch { /* */ } snd.current = null; setPlaying(false); };
  const ecache = useRef(new Map<string, Float32Array>());
  useEffect(() => { FileSystem.readAsStringAsync(KEYFILE).then((t) => { try { const j = JSON.parse(t); setEkey(j.key ?? ""); setEvoice(j.voice ?? ""); } catch { /* */ } }).catch(() => {}); }, []);
  const saveCfg = (k: string, v: string) => FileSystem.writeAsStringAsync(KEYFILE, JSON.stringify({ key: k.trim(), voice: v.trim() })).catch(() => {});
  useEffect(() => () => { snd.current?.unloadAsync().catch(() => {}); }, []);

  const make = (v: number) => {
    if (!lyrics.trim()) return Alert.alert("গানের কথা লিখুন");
    setErr(""); setBusy(true); stop();
    setTimeout(async () => {   // আগে "তৈরি হচ্ছে" দেখাতে দিই (রেন্ডার চলার সময় পর্দা কিছুক্ষণ থেমে থাকতে পারে)
      try {
        let o;
        if (src === "eleven") {   // ElevenLabs কণ্ঠ: প্রতিটি লাইন অনলাইনে বানিয়ে গানের তালে বসাই (খরচের অনুমতি নিয়ে)
          const key = ekey.trim(); if (!key) throw new Error("আগে ElevenLabs API চাবি বসিয়ে সংরক্ষণ করুন।");
          const vid = evoice.trim() || ELEVEN_VOICES[voice === "male" ? "male" : "female"].id, base = renderSong({ lyrics, style, voice, seconds: len, variant: v, vocal: false });
          const texts = Array.from(new Set(base.lines.map((l) => l.text))), todo = texts.filter((t) => !ecache.current.has(vid + "|" + t)), chars = todo.reduce((n, t) => n + t.length, 0);
          if (chars > 0 && !(await ask("এই গানের জন্য ElevenLabs-এ " + todo.length + "টি লাইন (" + chars + " অক্ষর) পাঠানো হবে। আপনার অ্যাকাউন্ট থেকে প্রায় " + chars + " ক্রেডিট খরচ হবে। চালাব?"))) return;
          try { for (let i = 0; i < todo.length; i++) { setProg("ElevenLabs কণ্ঠ " + (i + 1) + "/" + todo.length); ecache.current.set(vid + "|" + todo[i], await elevenLinePcm(key, vid, todo[i])); } } finally { setProg(""); }
          mixLines(base.pcm, base.lines, (t) => { const x = ecache.current.get(vid + "|" + t); return x ? { x, sr: 22050 } : undefined; });
          let pk = 0; for (let i = 0; i < base.pcm.length; i++) { base.pcm[i] = Math.tanh(base.pcm[i] * 1.1); pk = Math.max(pk, Math.abs(base.pcm[i])); } const g = pk > 0 ? 0.89 / pk : 1; for (let i = 0; i < base.pcm.length; i++) base.pcm[i] *= g;
          o = base; setNote("");
        } else if (src === "file") {   // নিজের ভয়েস-ফাইল (যেমন ElevenLabs থেকে নামানো) বাজনার ওপর বসাই
          if (!files.length) throw new Error("আগে ভয়েস-ফাইল বাছুন।");
          if (!(StudioExportMod as any)?.decodeToWav) throw new Error("ফাইল মেশানো শুধু ইনস্টল করা APK-তে কাজ করে।");
          const dir0 = (FileSystem.documentDirectory ?? "") + "songs/"; await FileSystem.makeDirectoryAsync(dir0, { intermediates: true }).catch(() => {});
          const vs: { x: Float32Array; sr: number }[] = [], tmp: string[] = [];
          try {
            for (let i = 0; i < files.length; i++) {
              setProg("ফাইল পড়া " + (i + 1) + "/" + files.length); const w = dir0 + "dec_" + i + "_" + Date.now().toString(36) + ".wav"; tmp.push(w);
              await (StudioExportMod as any).decodeToWav(files[i].uri, w.replace("file://", ""), 22050);
              const p = parseWav(fromBase64(await FileSystem.readAsStringAsync(w, { encoding: FileSystem.EncodingType.Base64 }))); vs.push({ x: p.pcm, sr: p.sr });
            }
          } finally { for (const t of tmp) await FileSystem.deleteAsync(t, { idempotent: true }).catch(() => {}); setProg(""); }
          const intro = (8 * 60) / STYLE_DEFS[style].bpm, base = renderSong({ lyrics, style, voice, seconds: voicesSeconds(vs) + intro * 2 + 4, variant: v, vocal: false });
          o = { ...base, pcm: mixVoiceFiles(base.pcm, vs, intro) }; o.seconds = o.pcm.length / 22050; setNote("");
        } else {
        o = renderSong({ lyrics, style, voice, seconds: len, variant: v, vocal: src === "synth" }); setNote("");
        if (src === "phone") {   // ফোনের নিজের বাংলা ভয়েসে প্রতিটি লাইন বলিয়ে গানের তালে বসাই
          const cache = new Map<string, { x: Float32Array; sr: number }>(), tmp: string[] = [], texts = Array.from(new Set(o.lines.map((l) => l.text)));
          try {
            for (let i = 0; i < texts.length; i++) {
              setProg("কণ্ঠ তৈরি " + (i + 1) + "/" + texts.length);
              const r = await makeVoice(texts[i], 1, voice === "male" ? 0.8 : 1.15, voice === "male" ? 0 : 1); tmp.push(r.uri);
              const w = parseWav(fromBase64(await FileSystem.readAsStringAsync(r.uri, { encoding: FileSystem.EncodingType.Base64 }))); cache.set(texts[i], { x: w.pcm, sr: w.sr });
            }
            mixLines(o.pcm, o.lines, (t) => cache.get(t));
            let pk = 0; for (let i = 0; i < o.pcm.length; i++) { o.pcm[i] = Math.tanh(o.pcm[i] * 1.1); pk = Math.max(pk, Math.abs(o.pcm[i])); }
            const g = pk > 0 ? 0.89 / pk : 1; for (let i = 0; i < o.pcm.length; i++) o.pcm[i] *= g;
          } catch (e: any) {
            setNote("ফোনের বাংলা কণ্ঠ পাওয়া যায়নি (" + String(e?.message ?? e).slice(0, 120) + ") — তাই নিজস্ব সুরেলা কণ্ঠে বানানো হলো।");
            o = renderSong({ lyrics, style, voice, seconds: len, variant: v });
          } finally { for (const t of tmp) await FileSystem.deleteAsync(t, { idempotent: true }).catch(() => {}); setProg(""); }
        }
        }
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
        <Text style={s.h}>কণ্ঠের ধরন</Text><View style={s.row}><Chip on={src === "phone"} label="🗣 ফোনের বাংলা কণ্ঠ (স্পষ্ট কথা)" onPress={() => setSrc("phone")} /><Chip on={src === "synth"} label="🤖 নিজস্ব সুরেলা কণ্ঠ" onPress={() => setSrc("synth")} /><Chip on={src === "file"} label="🎤 আমার ভয়েস-ফাইল" onPress={() => setSrc("file")} /><Chip on={src === "eleven"} label="🌟 ElevenLabs কণ্ঠ (ইন্টারনেট, ক্রেডিট)" onPress={() => setSrc("eleven")} /></View>
        {src === "eleven" ? <View style={{ marginTop: 6 }}>
          <Text style={{ color: C.dim, fontSize: 12 }}>মহিলা: Antorjoyi, পুরুষ: Rakin (ElevenLabs লাইব্রেরির বাংলা কণ্ঠ)। চাবি শুধু এই ফোনে সংরক্ষিত হয়, গিটহাব বা APK-তে নয়। প্রতিটি লাইনে ক্রেডিট খরচ হয়; পাঠানোর আগে অনুমতি চাইবে। এই কণ্ঠ API-তে চলতে পেইড প্ল্যান লাগতে পারে।</Text>
          <TextInput value={ekey} onChangeText={setEkey} onBlur={() => saveCfg(ekey, evoice)} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="ElevenLabs API চাবি" placeholderTextColor={C.dim} style={[s.input, { minHeight: 44, marginTop: 6 }]} />
          <TextInput value={evoice} onChangeText={setEvoice} onBlur={() => saveCfg(ekey, evoice)} autoCapitalize="none" autoCorrect={false} placeholder="নিজের ক্লোন কণ্ঠের নম্বর (ফাঁকা রাখলে Antorjoyi/Rakin)" placeholderTextColor={C.dim} style={[s.input, { minHeight: 44, marginTop: 6 }]} />
          <TouchableOpacity onPress={() => { saveCfg(ekey, evoice); Alert.alert("সংরক্ষিত", "চাবি এই ফোনে রাখা হলো।"); }} style={[s.btn, { alignSelf: "flex-start", marginTop: 6 }]}><Text style={s.btnT}>💾 চাবি সংরক্ষণ</Text></TouchableOpacity></View> : null}
        {src === "file" ? <View style={{ marginTop: 6 }}>
          <TouchableOpacity onPress={async () => { try { const r = await DocumentPicker.getDocumentAsync({ type: ["audio/*"], copyToCacheDirectory: true, multiple: true }); if (!r.canceled && r.assets?.length) setFiles((f) => [...f, ...r.assets.map((a) => ({ name: a.name, uri: a.uri }))]); } catch (e: any) { setErr(String(e?.message ?? e)); } }} style={[s.btn, { alignSelf: "flex-start" }]}><Text style={s.btnT}>➕ ভয়েস-ফাইল বাছুন (MP3/WAV)</Text></TouchableOpacity>
          {files.map((f, i) => <View key={f.uri + i} style={{ flexDirection: "row", alignItems: "center", marginTop: 4 }}><Text style={{ color: C.text, flex: 1 }} numberOfLines={1}>{i + 1}. {f.name}</Text><TouchableOpacity onPress={() => setFiles((a) => a.filter((_, k) => k !== i))}><Text style={{ color: C.danger, paddingHorizontal: 10 }}>✕</Text></TouchableOpacity></View>)}
          <Text style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>ফাইলগুলো ওপর থেকে নিচে পরপর বসবে, বাজনা ফাইলের দৈর্ঘ্য অনুযায়ী বানানো হবে (দৈর্ঘ্যের বাছাই এখানে কাজ করে না)।</Text></View> : null}
        <Text style={{ color: C.dim, fontSize: 12 }}>ফোনের কণ্ঠে কথা স্পষ্ট শোনায়, তবে এটা গানের তালে বসানো আবৃত্তি; সুরে পিচ ওঠানামা করে না। নিজস্ব কণ্ঠ সুরে গায় কিন্তু কথা অস্পষ্ট ও সিন্থের মতো। ফোনে বাংলা টেক্সট-টু-স্পিচ লাগে।</Text>
        <Text style={s.h}>গানের দৈর্ঘ্য (আনুমানিক)</Text><View style={s.row}>{LENS.map(([v, l]) => <Chip key={v} on={len === v} label={l} onPress={() => setLen(v)} />)}</View>
        <TouchableOpacity onPress={() => make(variant)} disabled={busy} style={[s.big, busy && { opacity: 0.5 }]}><Text style={{ color: "#111", fontWeight: "800" }}>🎵 গান বানাও</Text></TouchableOpacity>
        {busy ? <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}><ActivityIndicator color={C.accent} /><Text style={{ color: C.dim, marginLeft: 8, flex: 1 }}>{prog ? prog + " · " : ""}গান তৈরি হচ্ছে… ৩–৪ মিনিটের গানে কয়েক সেকেন্ড থেকে আধ মিনিট লাগতে পারে; পর্দা একটু থেমে থাকতে পারে।</Text></View> : null}
        {note ? <Text style={{ color: "#ffb74d", marginTop: 10 }}>{note}</Text> : null}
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
