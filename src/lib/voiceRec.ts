// মাইক রেকর্ডিং (expo-av)। ফাইল পড়ে সুর বদলানো হয় audioFiles.voiceFromRecording-এ।
import { Audio } from "expo-av";
let rec: Audio.Recording | null = null;
export async function startRecording(): Promise<void> {
  const p = await Audio.requestPermissionsAsync();
  if (!p.granted) throw new Error("মাইক্রোফোনের অনুমতি দেওয়া হয়নি। ফোনের Settings → অ্যাপ → অনুমতি → মাইক্রোফোন চালু করুন।");
  await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
  if (rec) { try { await rec.stopAndUnloadAsync(); } catch { /* */ } rec = null; }
  const r = new Audio.Recording();
  await r.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
  await r.startAsync(); rec = r;
}
export async function stopRecording(): Promise<string> {
  if (!rec) throw new Error("রেকর্ডিং চালু ছিল না।");
  const r = rec; rec = null;
  await r.stopAndUnloadAsync(); await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(() => {});
  const u = r.getURI(); if (!u) throw new Error("রেকর্ডিং ফাইল পাওয়া যায়নি।"); return u;
}
export async function cancelRecording(): Promise<void> {
  const r = rec; rec = null; if (!r) return;
  try { await r.stopAndUnloadAsync(); } catch { /* */ } await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(() => {});
}
