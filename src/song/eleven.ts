// ElevenLabs কণ্ঠে লাইন-ভিত্তিক বাংলা অডিও (ইন্টারনেট ও ইউজারের নিজের API চাবি লাগে; চাবি শুধু ফোনে থাকে, কোডে নয়)।
export const ELEVEN_VOICES = { female: { id: "bryAGjUvyuKznXufUdjk", name: "Antorjoyi" }, male: { id: "442PQXkjezzt1oLLSQvp", name: "Rakin" } } as const;

/** 16-বিট LE মনো PCM বাইট → Float32 */
export function pcm16ToFloat(buf: ArrayBuffer): Float32Array {
  const dv = new DataView(buf), n = Math.floor(buf.byteLength / 2), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = dv.getInt16(i * 2, true) / 32768; return out;
}
export function elevenError(status: number, body: string): string {
  const b = body.slice(0, 160).replace(/\s+/g, " ");
  if (status === 401) return "API চাবি ঠিক নয় (401)। ElevenLabs থেকে চাবি আবার কপি করে বসান।";
  if (status === 402 || status === 403) return "এই চাবি/প্ল্যানে এই কণ্ঠ বা API চলে না, অথবা ক্রেডিট শেষ (" + status + ")। " + b;
  if (status === 404) return "কণ্ঠটি পাওয়া যায়নি — কণ্ঠের নম্বর (voice id) ঠিক আছে কি না দেখুন (404)।";
  if (status === 422) return "অনুরোধ গ্রহণ হয়নি (422): " + b;
  if (status === 429) return "খুব দ্রুত অনেক অনুরোধ (429); একটু পরে চেষ্টা করুন।";
  return "ElevenLabs ত্রুটি (" + status + "): " + b;
}
export async function elevenLinePcm(key: string, voiceId: string, text: string): Promise<Float32Array> {
  const r = await fetch("https://api.elevenlabs.io/v1/text-to-speech/" + encodeURIComponent(voiceId) + "?output_format=pcm_22050", {
    method: "POST", headers: { "content-type": "application/json", "xi-api-key": key, accept: "audio/pcm" },
    body: JSON.stringify({ text, model_id: "eleven_multilingual_v2" }),
  });
  if (!r.ok) throw new Error(elevenError(r.status, await r.text().catch(() => "")));
  return pcm16ToFloat(await r.arrayBuffer());
}
