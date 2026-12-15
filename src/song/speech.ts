// ফোনের বাংলা ভয়েস (TTS) → WAV ডিকোড → গানের লাইনের সময়ে বসানো (সুর-মেলানো আবৃত্তি)।
// খাঁটি TypeScript; ফোনে TTS না থাকলে ডাকা অংশ (screen) ত্রুটি ধরে নিজস্ব কণ্ঠে ফিরে যায়।
import { SR } from "./engine";

export function parseWav(u: Uint8Array): { pcm: Float32Array; sr: number } {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), tag = (o: number) => String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]);
  if (u.length < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("WAV নয়");
  let o = 12, fmt = 1, ch = 1, sr = 22050, bits = 16, data = -1, len = 0;
  while (o + 8 <= u.length) {
    const id = tag(o), sz = dv.getUint32(o + 4, true);
    if (id === "fmt ") { fmt = dv.getUint16(o + 8, true); ch = dv.getUint16(o + 10, true); sr = dv.getUint32(o + 12, true); bits = dv.getUint16(o + 22, true); }
    else if (id === "data") { data = o + 8; len = Math.min(sz, u.length - data); break; }
    o += 8 + sz + (sz & 1);
  }
  if (data < 0) throw new Error("WAV-এ আওয়াজ নেই");
  const bps = bits / 8, n = Math.floor(len / (bps * ch)), pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = data + i * bps * ch; pcm[i] = fmt === 3 && bits === 32 ? dv.getFloat32(p, true) : bits === 16 ? dv.getInt16(p, true) / 32768 : bits === 8 ? (u[p] - 128) / 128 : 0; }
  return { pcm, sr };
}
export function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x; const n = Math.max(1, Math.floor((x.length * to) / from)), y = new Float32Array(n), k = from / to;
  for (let i = 0; i < n; i++) { const p = i * k, j = Math.floor(p), f = p - j; y[i] = (x[j] ?? 0) * (1 - f) + (x[j + 1] ?? x[j] ?? 0) * f; }
  return y;
}
/** পিচ না বদলিয়ে সময় টানা/গোটানো (সরল OLA)। factor = নতুন দৈর্ঘ্য / পুরোনো দৈর্ঘ্য */
export function stretch(x: Float32Array, factor: number): Float32Array {
  if (Math.abs(factor - 1) < 0.02 || x.length < 2048) return x;
  const N = 1024, Hs = N / 4, Ha = Hs / factor, outLen = Math.floor(x.length * factor), y = new Float32Array(outLen + N), w = new Float32Array(outLen + N), win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  for (let k = 0; ; k++) {
    const a = Math.floor(k * Ha), s = k * Hs; if (a + N > x.length || s >= outLen) break;
    for (let i = 0; i < N; i++) { y[s + i] += x[a + i] * win[i]; w[s + i] += win[i]; }
  }
  const out = new Float32Array(outLen); for (let i = 0; i < outLen; i++) out[i] = w[i] > 1e-3 ? y[i] / w[i] : 0; return out;
}
/** এক লাইনের আবৃত্তি (22050 Hz, শান্ত প্রান্ত ছাঁটা) → লাইনের জন্য বরাদ্দ সময়ে ফিট */
export function fitLine(speech: Float32Array, sr: number, slotSec: number): Float32Array {
  let x = resample(speech, sr, SR), a = 0, b = x.length - 1; const th = 0.02;
  while (a < b && Math.abs(x[a]) < th) a++; while (b > a && Math.abs(x[b]) < th) b--; x = x.subarray(Math.max(0, a - 200), Math.min(x.length, b + 200));
  const want = slotSec * SR * 0.96, f = Math.min(1.7, Math.max(0.6, want / Math.max(1, x.length)));
  let y = stretch(x, f), pk = 0; for (let i = 0; i < y.length; i++) pk = Math.max(pk, Math.abs(y[i]));
  const g = pk > 0 ? 0.85 / pk : 1, out = new Float32Array(y.length); for (let i = 0; i < y.length; i++) out[i] = y[i] * g; return out;
}
export function mixLines(pcm: Float32Array, lines: { t: number; dur: number; text: string }[], voiceOf: (text: string) => { x: Float32Array; sr: number } | undefined, gain = 0.9): void {
  for (const l of lines) { const v = voiceOf(l.text); if (!v) continue; const y = fitLine(v.x, v.sr, l.dur), a = Math.round(l.t * SR); for (let i = 0; i < y.length && a + i < pcm.length; i++) pcm[a + i] += y[i] * gain; }
}
