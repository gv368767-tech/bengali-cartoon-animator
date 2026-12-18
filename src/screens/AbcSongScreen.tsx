// 🔤 ABCD গান: অক্ষর, ছবি ও শব্দ গানের তালে এক এক করে জ্বলে; অক্ষরে চাপলে "A for Apple" বলে। অফলাইন।
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system";
import * as Speech from "expo-speech";
import { C } from "../lib/theme";
import { LETTERS, eventAt, renderAbc, timeline, totalSeconds } from "../song/abc";
import { encodeWav } from "../song/engine";
import { toBase64 } from "../song/b64";

const COLORS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#748ffc", "#da77f2", "#f783ac"];
export default function AbcSongScreen({ onBack }: { onBack: () => void }) {
  const ev = useMemo(() => timeline(), []);
  const [playing, setPlaying] = useState(false), [idx, setIdx] = useState(-1), [err, setErr] = useState(""), [loop, setLoop] = useState(true), [tap, setTap] = useState(-1);
  const snd = useRef<Audio.Sound | null>(null), pop = useRef(new Animated.Value(1)).current, loopRef = useRef(true); loopRef.current = loop;
  const cur = idx >= 0 ? ev[idx] : null, L = tap >= 0 ? LETTERS[tap] : cur && cur.letter >= 0 ? LETTERS[cur.letter] : null;
  useEffect(() => { pop.setValue(1.35); Animated.spring(pop, { toValue: 1, useNativeDriver: true, friction: 4 }).start(); }, [idx, tap]);
  useEffect(() => () => { snd.current?.unloadAsync().catch(() => {}); Speech.stop(); }, []);

  const stop = async () => { try { await snd.current?.unloadAsync(); } catch { /* */ } snd.current = null; setPlaying(false); setIdx(-1); };
  const play = async () => {
    if (playing) return stop(); setErr(""); setTap(-1); Speech.stop();
    try {
      const path = (FileSystem.documentDirectory ?? "") + "songs/abc_song_v1.wav", inf = await FileSystem.getInfoAsync(path);
      if (!inf.exists) { await FileSystem.makeDirectoryAsync((FileSystem.documentDirectory ?? "") + "songs/", { intermediates: true }).catch(() => {}); await FileSystem.writeAsStringAsync(path, toBase64(encodeWav(renderAbc())), { encoding: FileSystem.EncodingType.Base64 }); }
      const { sound } = await Audio.Sound.createAsync({ uri: path }, { shouldPlay: true, progressUpdateIntervalMillis: 60, isLooping: false });
      snd.current = sound; setPlaying(true);
      sound.setOnPlaybackStatusUpdate((st: any) => {
        if (!st.isLoaded) return; setIdx(eventAt((st.positionMillis ?? 0) / 1000, ev));
        if (st.didJustFinish) { if (loopRef.current) sound.replayAsync().catch(() => {}); else { setPlaying(false); setIdx(-1); sound.unloadAsync().catch(() => {}); snd.current = null; } }
      });
    } catch (e: any) { setErr("চালানো যায়নি: " + String(e?.message ?? e)); }
  };
  const say = (i: number) => { stop(); setTap(i); const x = LETTERS[i]; Speech.stop(); Speech.speak(x.l + ". " + x.l + " for " + x.w, { language: "en-US", rate: 0.8 }); };

  const col = L ? COLORS[LETTERS.indexOf(L) % COLORS.length] : C.accent;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: 44 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16 }}>
        <TouchableOpacity onPress={() => { stop(); Speech.stop(); onBack(); }}><Text style={{ color: C.text, fontSize: 16 }}>← ফিরুন</Text></TouchableOpacity>
        <Text style={{ color: C.text, fontWeight: "800", fontSize: 18, marginLeft: 14 }}>🔤 ABCD গান</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 50 }}>
        <View style={[s.stage, { borderColor: col }]}>
          {L ? <Animated.View style={{ alignItems: "center", transform: [{ scale: pop }] }}>
            <Text style={{ fontSize: 120, fontWeight: "900", color: col, lineHeight: 130 }}>{L.l}<Text style={{ fontSize: 70 }}>{L.l.toLowerCase()}</Text></Text>
            <Text style={{ fontSize: 80 }}>{L.e}</Text>
            <Text style={{ color: C.text, fontSize: 26, fontWeight: "800" }}>{L.l} for {L.w}</Text><Text style={{ color: C.dim, fontSize: 16 }}>{L.bn}</Text>
          </Animated.View> : <Animated.View style={{ alignItems: "center", transform: [{ scale: pop }] }}>
            <Text style={{ color: col, fontSize: 40, fontWeight: "900" }}>{cur ? cur.label : "🎵"}</Text>
            <Text style={{ color: C.dim, marginTop: 8, textAlign: "center" }}>{cur ? "🎶 গান চলছে…" : "▶ চাপুন, গান শুনুন ও অক্ষর দেখুন\nঅথবা নিচের অক্ষরে চাপুন"}</Text>
          </Animated.View>}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "center", marginTop: 12 }}>
          <TouchableOpacity onPress={play} style={s.btn}><Text style={s.btnT}>{playing ? "⏸ থামান" : "▶ গান চালান"}</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => setLoop(!loop)} style={[s.btn, { marginLeft: 8, backgroundColor: loop ? C.accent : C.panel2 }]}><Text style={[s.btnT, !loop && { color: C.text }]}>🔁 বারবার {loop ? "চালু" : "বন্ধ"}</Text></TouchableOpacity>
        </View>
        {err ? <Text style={{ color: C.danger, marginTop: 8, textAlign: "center" }}>{err}</Text> : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", marginTop: 16 }}>
          {LETTERS.map((x, i) => { const on = L === x; return <TouchableOpacity key={x.l} onPress={() => say(i)} style={[s.key, on && { backgroundColor: COLORS[i % COLORS.length], transform: [{ scale: 1.15 }] }]}><Text style={{ color: on ? "#111" : C.text, fontWeight: "800", fontSize: 18 }}>{x.l}</Text></TouchableOpacity>; })}
        </View>
        <Text style={{ color: C.dim, fontSize: 12, textAlign: "center", marginTop: 14 }}>সুরটি ঐতিহ্যবাহী ABC-গানের (সবার জন্য উন্মুক্ত)। সুর বাজে মিউজিক-বক্সের মতো; গানের শব্দ কণ্ঠে গাওয়া হয় না, অক্ষরে চাপলে ফোনের ইংরেজি কণ্ঠে "{LETTERS[0].l} for {LETTERS[0].w}" বলে। দৈর্ঘ্য প্রায় {Math.round(totalSeconds())} সেকেন্ড।</Text>
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  stage: { minHeight: 330, borderWidth: 3, borderRadius: 24, alignItems: "center", justifyContent: "center", padding: 12, backgroundColor: C.panel },
  btn: { backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 }, btnT: { color: "#111", fontWeight: "800" },
  key: { width: 46, height: 46, borderRadius: 12, backgroundColor: C.panel2, alignItems: "center", justifyContent: "center", margin: 4 },
});
