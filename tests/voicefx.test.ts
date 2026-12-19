import assert from "node:assert/strict";
import { pitchShift, shapeVoice } from "../src/song/voiceFx";
const SR = 22050, sine = (f: number, sec: number, amp = 0.5) => { const x = new Float32Array(Math.round(sec * SR)); for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * f * i) / SR); return x; };
const f0 = (y: Float32Array) => { const q = y.subarray(4000, 8096); let best = 0, bl = 1; for (let L = 40; L < 400; L++) { let c = 0; for (let i = 0; i + L < q.length; i++) c += q[i] * q[i + L]; if (c > best) { best = c; bl = L; } } return SR / bl; };   // স্বয়ংসম্পর্ক থেকে সুর (Hz)
const x = sine(200, 1.5); for (let i = 0; i < x.length; i++) x[i] += 0.2 * Math.sin((2 * Math.PI * 400 * i) / SR);
assert.equal(pitchShift(x, 1), x, "p=1 অপরিবর্তিত");
for (const p of [0.8, 1.25, 1.5]) {
  const y = pitchShift(x, p); assert.ok(Math.abs(y.length / x.length - 1) < 0.03, `দৈর্ঘ্য একই (p=${p}) ${y.length / x.length}`);
  const r = f0(y) / 200; assert.ok(Math.abs(r / p - 1) < 0.06, `সুর ${p} গুণ (পাওয়া ${r.toFixed(2)})`);
}
const big = sine(180, 10), t0 = Date.now(); pitchShift(big, 1.25); assert.ok(Date.now() - t0 < 4000, `১০ সেকেন্ড কণ্ঠে ${Date.now() - t0}ms`);
// ছাঁটা + আওয়াজ সমান
const sil = new Float32Array(SR), v = sine(250, 1, 0.2), buf = new Float32Array(SR * 3); buf.set(v, SR);
const out = shapeVoice(buf, 1); let pk = 0; for (const s of out) pk = Math.max(pk, Math.abs(s));
assert.ok(Math.abs(pk - 0.9) < 0.01, "শিখর ০.৯"); assert.ok(out.length / SR < 1.5 && out.length / SR > 1.1, `ছাঁটা হয়েছে (${(out.length / SR).toFixed(2)}s)`);
assert.throws(() => shapeVoice(sil, 1), /আওয়াজ/, "নীরব রেকর্ডিং ধরা পড়ে");
console.log("✅ নিজের কণ্ঠ: সুর বদল সঠিক, দৈর্ঘ্য একই, নীরবতা ছাঁটা, আওয়াজ সমান");
