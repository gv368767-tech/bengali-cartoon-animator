import assert from "node:assert/strict";
import { SR, STYLES, SongStyle, Voice, encodeWav, mtof, renderSong, syllabify } from "../src/song/engine";
const LY = "আমার মনের একতারা বাজে\nপথ হারানো পাখি ঘরে ফিরবে কি\nনদীর ধারে বসে ভাবি সারাবেলা\nমাঝি ভাই নাও ভাসাও ভাটির টানে";
(async () => {
  // ১) সিলেবল
  const cnt = (s: string) => syllabify(s).length;
  assert.equal(cnt("আমার"), 2); assert.equal(cnt("সোনার"), 2); assert.equal(cnt("বাংলা"), 2); assert.equal(cnt("একতারা"), 4);
  assert.deepEqual(syllabify("বা")[0], { on: ["b"], v: "a" }); assert.equal(syllabify("বাংলা")[0].coda, "N"); assert.equal(syllabify("মাঝি")[1].v, "i");
  assert.ok(syllabify(LY).length >= 30, "৪ লাইনে অন্তত ৩০ সিলেবল");
  console.log("✅ song: বাংলা → সিলেবল (" + syllabify(LY).length + "টি)");
  // ২) কণ্ঠের পিচ সুরের সঙ্গে মেলে (শুধু কণ্ঠ রেন্ডার, মাঝের অংশে অটোকোরিলেশন)
  for (const voice of ["male", "female"] as Voice[]) {
    const o = renderSong({ lyrics: LY, style: "pop", voice, seconds: 10, music: false }); let ok = 0, tot = 0;
    for (const nt of o.notes.filter((n) => n.dur > 0.3).slice(0, 12)) {
      const f0 = mtof(nt.midi), s = Math.round((nt.t + nt.dur * 0.5) * SR), w = Math.round(0.04 * SR); let best = 0, bl = 0;
      for (let lag = Math.round(SR / (f0 * 1.6)); lag <= Math.round(SR / (f0 * 0.6)); lag++) { let c = 0; for (let i = 0; i < w; i++) c += o.pcm[s + i] * o.pcm[s + i + lag]; if (c > best) { best = c; bl = lag; } }
      tot++; if (bl && Math.abs(SR / bl / f0 - 1) < 0.06) ok++;
    }
    assert.ok(tot >= 5 && ok / tot >= 0.8, `${voice}: পিচ-মিল ${ok}/${tot}`); console.log(`✅ song: ${voice} কণ্ঠের পিচ সুরের সঙ্গে মেলে (${ok}/${tot})`);
  }
  const m = renderSong({ lyrics: LY, style: "pop", voice: "male", seconds: 10, music: false }), f = renderSong({ lyrics: LY, style: "pop", voice: "female", seconds: 10, music: false });
  const avg = (a: { midi: number }[]) => a.reduce((s, x) => s + x.midi, 0) / a.length; assert.ok(avg(f.notes) > avg(m.notes) + 8, "মহিলা কণ্ঠ উঁচু সুরে");
  // ৩) প্রতিটি স্টাইল × কণ্ঠ: ফাঁকা/NaN নয়, ক্লিপ নয়
  for (const style of Object.keys(STYLES) as SongStyle[]) for (const voice of ["male", "female"] as Voice[]) {
    const o = renderSong({ lyrics: LY, style, voice, seconds: 15 }); let rms = 0, pk = 0, bad = 0; for (const x of o.pcm) { if (!Number.isFinite(x)) bad++; rms += x * x; if (Math.abs(x) > pk) pk = Math.abs(x); }
    rms = Math.sqrt(rms / o.pcm.length); assert.equal(bad, 0); assert.ok(rms > 0.03 && pk <= 0.9, `${style}/${voice} rms=${rms.toFixed(3)} peak=${pk.toFixed(2)}`);
  }
  console.log("✅ song: ৫ স্টাইল × ২ কণ্ঠ — শব্দ আছে, NaN/ক্লিপ নেই");
  // ৪) ৩–৪ মিনিটের গান
  for (const style of ["baul", "lofi"] as SongStyle[]) { const o = renderSong({ lyrics: LY + "\n\nআমি যে পথ চেয়ে থাকি\nতুমি আসবে ভেবে আজও জেগে থাকি", style, voice: "female", seconds: 200 }); assert.ok(o.seconds >= 170 && o.seconds <= 270, style + " দৈর্ঘ্য " + o.seconds.toFixed(0)); console.log(`✅ song: ${style} গান ${(o.seconds / 60).toFixed(1)} মিনিট, ${o.bars} বার`); }
  // ৫) WAV
  const w = encodeWav(new Float32Array(SR)), dv = new DataView(w.buffer); assert.equal(String.fromCharCode(...w.slice(0, 4)), "RIFF"); assert.equal(dv.getUint32(24, true), SR); assert.equal(w.length, 44 + SR * 2);
  assert.throws(() => renderSong({ lyrics: "  ", style: "pop", voice: "male" }), /কথা/);
  console.log("✅ song: WAV হেডার/দৈর্ঘ্য ঠিক");
})();

// ---- base64 + ভ্যারিয়েন্ট ----
(async () => {
  const { toBase64 } = await import("../src/song/b64");
  for (const n of [0, 1, 2, 3, 4, 5, 1000, 20001]) { const u = new Uint8Array(n).map((_, i) => (i * 37 + 11) & 255); assert.equal(toBase64(u), Buffer.from(u).toString("base64"), "b64 n=" + n); }
  const a = renderSong({ lyrics: LY, style: "pop", voice: "male", seconds: 10, music: false }), b = renderSong({ lyrics: LY, style: "pop", voice: "male", seconds: 10, music: false, variant: 1 });
  assert.ok(a.notes.some((n, i) => n.midi !== b.notes[i]?.midi), "ভ্যারিয়েন্টে সুর বদলায়");
  console.log("✅ song: base64 ও 'নতুন সুর' ভ্যারিয়েন্ট");
})();

// ---- ফোনের কণ্ঠ মেশানো (speech.ts) ----
(async () => {
  const { fromBase64, toBase64 } = await import("../src/song/b64");
  const { parseWav, stretch, fitLine, mixLines } = await import("../src/song/speech");
  const u = new Uint8Array(1001).map((_, i) => (i * 53 + 7) & 255); assert.deepEqual(Array.from(fromBase64(toBase64(u))), Array.from(u), "b64 round-trip");
  const tone = new Float32Array(16000 * 2).map((_, i) => 0.5 * Math.sin((2 * Math.PI * 200 * i) / 16000));
  const w = parseWav(encodeWav(tone, 16000)); assert.equal(w.sr, 16000); assert.ok(Math.abs(w.pcm.length - tone.length) < 2 && Math.abs(w.pcm[40] - tone[40]) < 1e-3, "parseWav");
  const st = stretch(new Float32Array(22050).map((_, i) => Math.sin(i / 7)), 1.5); assert.ok(Math.abs(st.length - 33075) < 5, "stretch দৈর্ঘ্য");
  const fit = fitLine(tone, 16000, 1.2); assert.ok(Math.abs(fit.length / 22050 - 1.15) < 0.35, "fitLine ~স্লট"); let pk = 0; for (const x of fit) pk = Math.max(pk, Math.abs(x)); assert.ok(pk <= 0.9 && pk > 0.5);
  const o = renderSong({ lyrics: LY, style: "baul", voice: "male", seconds: 30, vocal: false }); assert.ok(o.lines.length >= 4 && o.lines[0].text.length > 0 && o.lines[1].t > o.lines[0].t, "লাইনের সময়");
  const base = o.pcm.slice(); mixLines(o.pcm, o.lines, () => ({ x: tone, sr: 16000 })); let d = 0; for (let i = 0; i < base.length; i++) d += Math.abs(o.pcm[i] - base[i]); assert.ok(d > 50, "মেশানো হয়েছে");
  console.log("✅ song: ফোন-কণ্ঠ (WAV পার্স, টানা, ফিট, মেশানো)");
})();

// ---- নিজের ভয়েস-ফাইল মেশানো ----
(async () => {
  const { mixVoiceFiles, voicesSeconds } = await import("../src/song/speech");
  const v1 = { x: new Float32Array(16000 * 3).map((_, i) => 0.4 * Math.sin(i / 5)), sr: 16000 }, v2 = { x: new Float32Array(16000 * 2).map((_, i) => 0.3 * Math.sin(i / 3)), sr: 16000 };
  const m = new Float32Array(22050 * 4).fill(0); const out = mixVoiceFiles(m, [v1, v2], 2);
  assert.ok(out.length >= 22050 * (2 + 3 + 0.8 + 2 + 0.8), "ট্র্যাক বাড়ে"); assert.ok(Math.abs(voicesSeconds([v1, v2]) - 6.6) < 0.01);
  let pre = 0, post = 0; for (let i = 0; i < 22050 * 1.5; i++) pre += Math.abs(out[i]); for (let i = 22050 * 3; i < 22050 * 4; i++) post += Math.abs(out[i]); assert.ok(pre < 1 && post > 500, "ভয়েস ঠিক সময়ে শুরু");
  console.log("✅ song: নিজের ভয়েস-ফাইল মেশানো");
})();

// ---- ElevenLabs PCM ও ত্রুটি-বার্তা ----
(async () => {
  const { pcm16ToFloat, elevenError, ELEVEN_VOICES } = await import("../src/song/eleven");
  const b = new ArrayBuffer(6), dv = new DataView(b); dv.setInt16(0, 16384, true); dv.setInt16(2, -32768, true); dv.setInt16(4, 0, true);
  const f = pcm16ToFloat(b); assert.equal(f.length, 3); assert.ok(Math.abs(f[0] - 0.5) < 1e-6 && f[1] === -1 && f[2] === 0);
  assert.ok(elevenError(401, "").includes("চাবি") && elevenError(402, "x").includes("ক্রেডিট") && elevenError(500, "boom").includes("500"));
  assert.ok(ELEVEN_VOICES.female.id.length > 10 && ELEVEN_VOICES.male.id.length > 10);
  console.log("✅ song: ElevenLabs PCM রূপান্তর ও ত্রুটি-বার্তা");
})();
