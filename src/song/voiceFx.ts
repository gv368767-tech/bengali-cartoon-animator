// নিজের রেকর্ড-করা কণ্ঠ → চরিত্রের কণ্ঠ: শুরু-শেষের নীরবতা ছাঁটা, সুর বদল (সময় একই), আওয়াজ সমান। সম্পূর্ণ অফলাইন, কোনো AI নয়।
import { resample } from "./speech";
export const MIN_P = 0.6, MAX_P = 1.8;
/** WSOLA: সুর না বদলে সময় টানা/গোটানো। factor = নতুন দৈর্ঘ্য / পুরোনো দৈর্ঘ্য। প্রতিটি খণ্ড আগেরটার সঙ্গে তরঙ্গ-মিলিয়ে বসে, তাই সাধারণ OLA-র মতো গুনগুন/ভাঙা শব্দ হয় না। */
export function wsola(x: Float32Array, factor: number): Float32Array {
  if (Math.abs(factor - 1) < 0.01 || x.length < 4096) return x;
  const N = 1024, Hs = N / 2, D = 220, outLen = Math.floor(x.length * factor), y = new Float32Array(outLen + 2 * N), w = new Float32Array(outLen + 2 * N), win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);   // Hann, ৫০% ওভারল্যাপে যোগফল ১
  let prev = 0;   // আগের খণ্ডের শুরু (ইনপুটে)
  for (let k = 0; ; k++) {
    const s = k * Hs; if (s >= outLen) break;
    let a = Math.round(s / factor);
    if (k > 0) {   // আগের খণ্ডের স্বাভাবিক ধারাবাহিকতার সঙ্গে সবচেয়ে মেলে এমন জায়গা খোঁজা
      const nat = prev + Hs; let best = -Infinity, bd = 0;
      for (let d = -D; d <= D; d += 2) {
        const c = a + d; if (c < 0 || c + N > x.length || nat + N > x.length) continue;
        let r = 0; for (let i = 0; i < N; i += 4) r += x[nat + i] * x[c + i]; if (r > best) { best = r; bd = d; }
      }
      a += bd;
    }
    if (a < 0 || a + N > x.length) { if (a + N > x.length) break; a = Math.max(0, a); }
    for (let i = 0; i < N; i++) { y[s + i] += x[a + i] * win[i]; w[s + i] += win[i]; }
    prev = a;
  }
  const out = new Float32Array(outLen); for (let i = 0; i < outLen; i++) out[i] = w[i] > 1e-3 ? y[i] / w[i] : 0; return out;
}
/** সুর বদল, দৈর্ঘ্য একই: p>1 সরু, p<1 ভারী */
export function pitchShift(x: Float32Array, p: number): Float32Array {
  const q = Math.min(MAX_P, Math.max(MIN_P, p)); if (Math.abs(q - 1) < 0.02) return x;
  const y = wsola(resample(x, q, 1), q), out = new Float32Array(x.length); out.set(y.subarray(0, x.length)); return out;   // দ্রুত বাজালে সুর চড়ে, তারপর সময় আগের মাপে টানা
}
export function shapeVoice(x: Float32Array, p: number, sr = 22050): Float32Array {
  let pk = 0; for (let i = 0; i < x.length; i++) pk = Math.max(pk, Math.abs(x[i]));
  if (pk < 1e-3) throw new Error("কোনো আওয়াজ ধরা পড়েনি। মাইকের কাছে স্পষ্ট করে বলুন।");
  const th = Math.max(0.02, pk * 0.06); let a = 0, b = x.length - 1;
  while (a < b && Math.abs(x[a]) < th) a++; while (b > a && Math.abs(x[b]) < th) b--;
  const pad = Math.round(0.12 * sr), y = pitchShift(x.slice(Math.max(0, a - pad), Math.min(x.length, b + pad + 1)), p);
  let m = 0; for (let i = 0; i < y.length; i++) m = Math.max(m, Math.abs(y[i]));
  const g = m > 0 ? 0.9 / m : 1, out = new Float32Array(y.length); for (let i = 0; i < y.length; i++) out[i] = y[i] * g; return out;
}
