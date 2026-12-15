// অফলাইন বাংলা গান-জেনারেটর (কোনো AI মডেল/API/ডেটাসেট ছাড়া, শুধু গণিত)।
// ১) বাংলা কথা → সিলেবল  ২) নিজে সুর (স্কেল+কর্ড অনুযায়ী)  ৩) ফরম্যান্ট-সিন্থেসিস কণ্ঠ (পুরুষ/মহিলা)
// ৪) স্টাইল-ভিত্তিক বাজনা (বাউল/লোক/লোফাই/পপ/ব্যান্ড)  ৫) WAV।
// সীমা: এটা ভোকাল-সিন্থ, আসল মানুষের গলা নয় — রোবটিক শোনাবে; উচ্চারণ আনুমানিক।
export const SR = 22050;
export type SongStyle = "baul" | "folk" | "lofi" | "pop" | "band";
export type Voice = "male" | "female";
export type Syl = { on: string[]; v: string; coda?: string };

// ---------- ১) বাংলা → সিলেবল ----------
const isCons = (c: number) => (c >= 0x0995 && c <= 0x09B9) || c === 0x09DC || c === 0x09DD || c === 0x09DF || c === 0x09CE;
const SIGN: Record<number, string> = { 0x09BE: "a", 0x09BF: "i", 0x09C0: "i", 0x09C1: "u", 0x09C2: "u", 0x09C3: "i", 0x09C7: "e", 0x09C8: "oi", 0x09CB: "o", 0x09CC: "ou" };
const INDEP: Record<number, string> = { 0x0985: "ɔ", 0x0986: "a", 0x0987: "i", 0x0988: "i", 0x0989: "u", 0x098A: "u", 0x098B: "i", 0x098F: "e", 0x0990: "oi", 0x0993: "o", 0x0994: "ou" };
const consClass = (c: number): string => {
  if (c === 0x0995 || c === 0x0996) return "k"; if (c === 0x0997 || c === 0x0998) return "g"; if (c === 0x0999) return "N";
  if (c === 0x099A || c === 0x099B) return "c"; if (c === 0x099C || c === 0x099D) return "j"; if (c === 0x099E) return "n";
  if (c === 0x099F || c === 0x09A0) return "T"; if (c === 0x09A1 || c === 0x09A2) return "D"; if (c === 0x09A3) return "n";
  if (c === 0x09A4 || c === 0x09A5 || c === 0x09CE) return "t"; if (c === 0x09A6 || c === 0x09A7) return "d"; if (c === 0x09A8) return "n";
  if (c === 0x09AA || c === 0x09AB) return "p"; if (c === 0x09AC || c === 0x09AD) return "b"; if (c === 0x09AE) return "m";
  if (c === 0x09AF) return "j"; if (c === 0x09B0 || c === 0x09DC || c === 0x09DD) return "r"; if (c === 0x09B2) return "l";
  if (c === 0x09B6 || c === 0x09B7 || c === 0x09B8) return "s"; if (c === 0x09B9) return "h"; if (c === 0x09DF) return "y";
  return "t";
};
export function syllabify(line: string): Syl[] {
  const out: Syl[] = [];
  for (const word of line.split(/[\s,।!?;:"'()\-–—]+/).filter(Boolean)) {
    const ws: Syl[] = []; let pend: string[] = [], join = false;
    const flush = (on: string[], v: string) => ws.push({ on, v });
    for (const ch of word) {
      const c = ch.codePointAt(0)!;
      if (isCons(c)) { if (pend.length && !join) { flush(pend, "ɔ"); pend = []; } join = false; pend.push(consClass(c)); }
      else if (c === 0x09CD) join = true;
      else if (SIGN[c]) { flush(pend, SIGN[c]); pend = []; join = false; }
      else if (INDEP[c]) { if (pend.length) { flush(pend, "ɔ"); pend = []; } flush([], INDEP[c]); }
      else if (c === 0x0982 || c === 0x0981 || c === 0x0983) { if (pend.length) { flush(pend, "ɔ"); pend = []; } if (ws.length) ws[ws.length - 1].coda = c === 0x0983 ? "h" : "N"; }
    }
    if (pend.length) { if (ws.length) ws[ws.length - 1].coda = pend[0]; else flush(pend, "ɔ"); }   // শব্দের শেষে অ-লোপ
    out.push(...ws);
  }
  return out;
}

// ---------- সাধারণ ----------
const rng = (seed: number) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// ---------- ২) কণ্ঠ: ফরম্যান্ট-সিন্থেসিস ----------
const FORM: Record<string, [number, number, number]> = { a: [700, 1220, 2600], e: [480, 1900, 2550], i: [300, 2200, 3000], o: [480, 830, 2550], u: [330, 870, 2400], "ɔ": [600, 1000, 2500] };
class Res { y1 = 0; y2 = 0; a1 = 0; a2 = 0; b0 = 0; set(f: number, bw: number) { const r = Math.exp(-Math.PI * bw / SR); this.a1 = 2 * r * Math.cos(2 * Math.PI * f / SR); this.a2 = -r * r; this.b0 = 1 - r; } run(x: number) { const y = this.b0 * x + this.a1 * this.y1 + this.a2 * this.y2; this.y2 = this.y1; this.y1 = y; return y; } }
const vowelFormants = (v: string, k: number, t: number): [number, number, number] => {   // দ্বিস্বর: শেষ ৪০%-এ দ্বিতীয় স্বরের দিকে
  const a = FORM[v[0]] ?? FORM.a, b = FORM[v[1] ?? v[0]] ?? a, m = v.length > 1 ? Math.max(0, Math.min(1, (t - 0.55) / 0.4)) : 0;
  return [(a[0] + (b[0] - a[0]) * m) * k, (a[1] + (b[1] - a[1]) * m) * k, (a[2] + (b[2] - a[2]) * m) * k];
};
type Cs = { dur: number; voiced: boolean; noise: number; hz: number; bw: number; amp: number; murmur: number };
const CONS: Record<string, Cs> = {
  k: { dur: .045, voiced: false, noise: 1, hz: 1700, bw: 900, amp: .55, murmur: 0 }, g: { dur: .04, voiced: true, noise: .5, hz: 1500, bw: 800, amp: .35, murmur: .5 },
  c: { dur: .06, voiced: false, noise: 1, hz: 3600, bw: 1400, amp: .55, murmur: 0 }, j: { dur: .055, voiced: true, noise: .6, hz: 3300, bw: 1300, amp: .4, murmur: .5 },
  T: { dur: .04, voiced: false, noise: 1, hz: 2400, bw: 1100, amp: .5, murmur: 0 }, D: { dur: .04, voiced: true, noise: .5, hz: 2200, bw: 1000, amp: .35, murmur: .5 },
  t: { dur: .04, voiced: false, noise: 1, hz: 3900, bw: 1500, amp: .5, murmur: 0 }, d: { dur: .04, voiced: true, noise: .5, hz: 3500, bw: 1400, amp: .35, murmur: .5 },
  p: { dur: .04, voiced: false, noise: 1, hz: 800, bw: 700, amp: .5, murmur: 0 }, b: { dur: .04, voiced: true, noise: .5, hz: 700, bw: 600, amp: .35, murmur: .5 },
  s: { dur: .08, voiced: false, noise: 1, hz: 5200, bw: 2200, amp: .35, murmur: 0 }, h: { dur: .06, voiced: false, noise: 1, hz: 1800, bw: 2500, amp: .22, murmur: 0 },
  m: { dur: .07, voiced: true, noise: 0, hz: 250, bw: 120, amp: .9, murmur: 1 }, n: { dur: .06, voiced: true, noise: 0, hz: 300, bw: 130, amp: .9, murmur: 1 }, N: { dur: .07, voiced: true, noise: 0, hz: 280, bw: 130, amp: .9, murmur: 1 },
  r: { dur: .035, voiced: true, noise: 0, hz: 1300, bw: 500, amp: .5, murmur: 1 }, l: { dur: .05, voiced: true, noise: 0, hz: 900, bw: 400, amp: .6, murmur: 1 }, y: { dur: .04, voiced: true, noise: 0, hz: 2100, bw: 500, amp: .5, murmur: 1 },
};
function renderCons(out: Float32Array, at: number, cls: string, f0: number, r: () => number, gain: number): number {
  const cs = CONS[cls]; if (!cs) return 0; const n = Math.round(cs.dur * SR), res = new Res(); res.set(cs.hz, cs.bw); let ph = 0, lp = 0;
  for (let i = 0; i < n; i++) { const idx = at + i; if (idx < 0 || idx >= out.length) continue; const t = i / n, env = cs.noise > 0 ? Math.exp(-4 * t) : Math.sin(Math.PI * Math.min(1, t * 1.2));
    let x = 0; if (cs.noise > 0) x += (r() * 2 - 1) * cs.noise;
    if (cs.voiced || cs.murmur) { ph += f0 / SR; if (ph >= 1) ph -= 1; lp += 0.3 * ((ph * 2 - 1) - lp); x += lp * (cs.murmur || 0.6); }
    out[idx] += res.run(x) * env * cs.amp * gain * 3; }
  return n;
}
function renderVowel(out: Float32Array, at: number, dur: number, f0: number, v: string, voice: Voice, r: () => number, gain: number) {
  const n = Math.round(dur * SR), k = voice === "female" ? 1.17 : 1, rs = [new Res(), new Res(), new Res()], bw = [80, 100, 130], gn = [1, 0.7, 0.35];
  let ph = 0, lp = 0, upd = 0; const att = Math.min(0.03 * SR, n / 3), rel = Math.min(0.06 * SR, n / 3);
  for (let i = 0; i < n; i++) { const idx = at + i; if (idx < 0 || idx >= out.length) continue; const t = i / SR;
    if (upd-- <= 0) { const fm = vowelFormants(v, k, i / n); for (let j = 0; j < 3; j++) rs[j].set(fm[j], bw[j]); upd = 64; }
    const vib = 1 + 0.011 * Math.sin(2 * Math.PI * 5.4 * t) * Math.min(1, t / 0.25); ph += f0 * vib / SR; if (ph >= 1) ph -= 1;
    lp += 0.45 * ((ph * 2 - 1) - lp); const src = lp + (r() * 2 - 1) * 0.04;
    const env = Math.min(1, i / att) * Math.min(1, (n - i) / rel);
    out[idx] += (rs[0].run(src) * gn[0] + rs[1].run(src) * gn[1] + rs[2].run(src) * gn[2]) * env * gain * 2.2; }
}
/** একটি সিলেবল গাওয়া: স্বর `at`-তে শুরু (বিট-এ), ব্যঞ্জন তার আগে। */
export function singSyllable(out: Float32Array, at: number, dur: number, f0: number, s: Syl, voice: Voice, r: () => number, gain = 0.5) {
  let t = at; for (let i = s.on.length - 1; i >= 0; i--) t -= Math.round((CONS[s.on[i]]?.dur ?? 0) * SR);
  for (const c of s.on) t += renderCons(out, t, c, f0, r, gain);
  const coda = s.coda ? CONS[s.coda] : undefined, codaDur = coda ? Math.min(coda.dur, dur * 0.3) : 0;
  renderVowel(out, at, dur - codaDur, f0, s.v, voice, r, gain);
  if (s.coda) renderCons(out, at + Math.round((dur - codaDur) * SR), s.coda, f0, r, gain);
}

// ---------- বাজনা ----------
const kick = (o: Float32Array, a: number, g: number) => { const n = Math.round(.22 * SR); let ph = 0; for (let i = 0; i < n && a + i < o.length; i++) { const t = i / SR; ph += (45 + 90 * Math.exp(-t * 30)) / SR; o[a + i] += Math.sin(2 * Math.PI * ph) * Math.exp(-t * 14) * g; } };
const snare = (o: Float32Array, a: number, g: number, r: () => number) => { const n = Math.round(.16 * SR); for (let i = 0; i < n && a + i < o.length; i++) { const t = i / SR; o[a + i] += ((r() * 2 - 1) * .7 + Math.sin(2 * Math.PI * 190 * t) * .5) * Math.exp(-t * 22) * g; } };
const hat = (o: Float32Array, a: number, g: number, r: () => number) => { const n = Math.round(.04 * SR); let p = 0; for (let i = 0; i < n && a + i < o.length; i++) { const x = r() * 2 - 1, y = x - p; p = x; o[a + i] += y * Math.exp(-i / (.012 * SR)) * g; } };
const dhol = (o: Float32Array, a: number, g: number, r: () => number, high: boolean) => { const n = Math.round(.18 * SR); let ph = 0; for (let i = 0; i < n && a + i < o.length; i++) { const t = i / SR, f = high ? 220 + 40 * Math.exp(-t * 25) : 90 + 50 * Math.exp(-t * 30); ph += f / SR; o[a + i] += (Math.sin(2 * Math.PI * ph) * Math.exp(-t * (high ? 18 : 12)) + (high ? (r() * 2 - 1) * .25 * Math.exp(-t * 60) : 0)) * g; } };
function pluck(o: Float32Array, a: number, f: number, dur: number, g: number, r: () => number, decay = 0.996) {
  const len = Math.max(2, Math.round(SR / f)), buf = new Float32Array(len); for (let i = 0; i < len; i++) buf[i] = r() * 2 - 1; const n = Math.round(dur * SR);
  for (let i = 0, p = 0; i < n && a + i < o.length; i++) { o[a + i] += buf[p] * g; const q = (p + 1) % len; buf[p] = 0.5 * (buf[p] + buf[q]) * decay; p = q; }
}
function tone(o: Float32Array, a: number, f: number, dur: number, g: number, kind: "pad" | "bass" | "saw" | "pw") {
  const n = Math.round(dur * SR), att = Math.min(.03 * SR, n / 3), rel = Math.min((kind === "pad" ? .25 : .06) * SR, n / 2); let ph = 0, lp = 0;
  for (let i = 0; i < n && a + i < o.length; i++) { ph += f / SR; if (ph >= 1) ph -= 1; const env = Math.min(1, i / att) * Math.min(1, (n - i) / rel);
    let x: number;
    if (kind === "bass") x = Math.sin(2 * Math.PI * ph) + .4 * Math.sin(4 * Math.PI * ph);
    else if (kind === "pad") x = Math.sin(2 * Math.PI * ph) + .5 * Math.sin(4 * Math.PI * ph) + .25 * Math.sin(6 * Math.PI * ph);
    else if (kind === "pw") { lp += .25 * ((ph < .3 ? 1 : -1) - lp); x = lp; }
    else { lp += .22 * ((ph * 2 - 1) - lp); x = Math.tanh(lp * 3); }
    o[a + i] += x * env * g; }
}

// ---------- স্টাইল ----------
type StyleDef = { bpm: number; scale: number[]; prog: number[]; swing: number; sev: boolean };
export const STYLES: Record<SongStyle, StyleDef> = {
  baul: { bpm: 92, scale: [0, 2, 4, 5, 7, 9, 10], prog: [0, 0, 0, 0], swing: 0, sev: false },
  folk: { bpm: 78, scale: [0, 2, 3, 5, 7, 9, 10], prog: [0, 6, 0, 4], swing: 0, sev: false },
  lofi: { bpm: 76, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 3, 6], swing: 0.12, sev: true },
  pop: { bpm: 110, scale: [0, 2, 4, 5, 7, 9, 11], prog: [0, 4, 5, 3], swing: 0, sev: false },
  band: { bpm: 118, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 2, 6], swing: 0, sev: false },
};
const degSemi = (sc: number[], d: number) => sc[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
const KEY_PC = 2;   // D

// ---------- ৩) সুর ----------
export type Note = { syl: Syl; beat: number; beats: number; midi: number };
export function composeLine(syls: Syl[], st: StyleDef, voice: Voice, seed: number, lastLine: boolean, startBeat: number): { notes: Note[]; beats: number } {
  const r = rng(seed), base = (voice === "female" ? 62 : 50), n = syls.length, pat = [1, 1, .5, .5, 1, 1.5, 1, .5, .5, 1], notes: Note[] = [];
  let deg = r() < .5 ? 0 : 2, beat = startBeat; const peak = 4 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const last = i === n - 1, t = i / Math.max(1, n - 1), target = last ? (lastLine ? 0 : 4) : t < .6 ? peak * (t / .6) : peak * (1 - (t - .6) / .4) + 1;
    if (!last) { const opts = [-2, -1, -1, 0, 1, 1, 2], pick = opts[Math.floor(r() * opts.length)]; const toward = Math.sign(target - deg); deg += r() < .55 ? toward : pick; if (i % 4 === 0 && r() < .4) deg = Math.round(deg / 2) * 2; } else deg = target;
    deg = Math.max(0, Math.min(9, deg));
    const len = last ? 2 : pat[(i + Math.floor(r() * 3)) % pat.length];
    notes.push({ syl: syls[i], beat, beats: len, midi: base + degSemi(st.scale, deg) }); beat += len;
  }
  return { notes, beats: beat - startBeat };
}

// ---------- ৪+৫) গান রেন্ডার ----------
export type SongOpts = { lyrics: string; style: SongStyle; voice: Voice; seconds?: number; music?: boolean; vocal?: boolean; variant?: number };
export type SongOut = { pcm: Float32Array; seconds: number; notes: { t: number; dur: number; midi: number }[]; bars: number; lines: { t: number; dur: number; text: string }[] };
export function renderSong(o: SongOpts): SongOut {
  const st = STYLES[o.style], spb = 60 / st.bpm, bar = 4, target = Math.max(8, o.seconds ?? 200), withMusic = o.music !== false, withVocal = o.vocal !== false;
  const stanzas = o.lyrics.split(/\n\s*\n/).map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
  if (!stanzas.length) throw new Error("গানের কথা লিখুন।");
  type Seg = { kind: "intro" | "sing" | "break" | "outro"; beat: number; bars: number; notes?: Note[] };
  const segs: Seg[] = []; let beat = 0; const secOf = (b: number) => b * spb;
  segs.push({ kind: "intro", beat, bars: 2 }); beat += 2 * bar;
  let si = 0, sung = 0; const lineBeats: { beat: number; beats: number; text: string }[] = [];
  while (secOf(beat) < target - 8 * bar * spb || sung === 0) {
    const stanza = stanzas[si % stanzas.length], seedBase = hash(stanza.join("|") + o.style + o.voice) + (o.variant ?? 0) * 7919, notes: Note[] = [];
    stanza.forEach((line, li) => {
      const syls = syllabify(line); if (!syls.length) return;
      const c = composeLine(syls, st, o.voice, seedBase + li * 977, li === stanza.length - 1, beat); notes.push(...c.notes); lineBeats.push({ beat, beats: c.beats, text: line });
      beat += Math.ceil((c.beats + 1) / bar) * bar;
    });
    segs.push({ kind: "sing", beat: beat, bars: 0, notes }); si++; sung++;
    if (sung % 2 === 0) { segs.push({ kind: "break", beat, bars: 4 }); beat += 4 * bar; } else { beat += bar; }
    if (sung > 40) break;
  }
  segs.push({ kind: "outro", beat, bars: 2 }); beat += 2 * bar;
  const total = Math.ceil(secOf(beat) * SR) + SR * 2, pcm = new Float32Array(total), r = rng(12345), noteOut: SongOut["notes"] = [];
  const at = (b: number) => Math.round(b * spb * SR), swingOf = (step: number, b: number) => (step % 2 === 1 ? b + st.swing * 0.5 : b);
  // বাজনা
  const totalBars = Math.round(beat / bar);
  if (withMusic) for (let bi = 0; bi < totalBars; bi++) {
    const b0 = bi * bar, deg = st.prog[bi % 4], root = 38 + KEY_PC - 2 + degSemi(st.scale, deg), tri = [0, 2, 4].map((k) => 50 + KEY_PC - 2 + degSemi(st.scale, deg + k)), seg = segs.find((s) => b0 >= s.beat && b0 < s.beat + (s.kind === "sing" ? 1e9 : s.bars * bar)), sparse = seg?.kind === "intro" || seg?.kind === "outro";
    const drum = (step: number, kind: "k" | "s" | "h" | "dl" | "dh", g: number) => { const a = at(swingOf(step, b0 + step * 0.5)); if (kind === "k") kick(pcm, a, g); else if (kind === "s") snare(pcm, a, g, r); else if (kind === "h") hat(pcm, a, g, r); else dhol(pcm, a, g, r, kind === "dh"); };
    if (o.style === "baul") {
      for (let b = 0; b < 4; b++) { pluck(pcm, at(b0 + b), mtof(root + 12), 1.3 * spb * 2, .16, r, .9985); }
      pluck(pcm, at(b0), mtof(root), 4 * spb, .18, r, .9993); pluck(pcm, at(b0 + 2), mtof(root + 7), 3 * spb, .12, r, .9993);
      if (!sparse) { [0, 1.5, 2, 3, 3.5].forEach((s, i) => drum(s * 2, i % 2 ? "dh" : "dl", .3)); }
      for (let s = 0; s < 8; s++) pluck(pcm, at(b0 + s * .5), mtof(root + 24 + (s % 3 === 0 ? 2 : 0)), .5 * spb, .06, r, .985);
    } else if (o.style === "folk") {
      tri.forEach((m, k) => pluck(pcm, at(b0 + k * .25), mtof(m + 12), 3 * spb, .1, r, .998)); pluck(pcm, at(b0), mtof(root), 3.5 * spb, .22, r, .9993);
      for (let s = 0; s < 8; s++) pluck(pcm, at(b0 + s * .5), mtof(tri[s % 3] + 12), .45 * spb, .07, r, .99);
      if (!sparse) { drum(0, "dl", .35); drum(3, "dh", .22); drum(4, "dl", .3); drum(6, "dh", .22); }
    } else if (o.style === "lofi") {
      tri.forEach((m, k) => tone(pcm, at(b0), mtof(m + (k === 0 ? 0 : 0)), 3.8 * spb, .09, "pad")); tone(pcm, at(b0), mtof(tri[0] + 11 + (st.scale[(deg + 6) % 7] > 9 ? -1 : 0) - 11 + 10), 3.8 * spb, .06, "pad");
      tone(pcm, at(b0), mtof(root), 1.8 * spb, .3, "bass"); tone(pcm, at(b0 + 2.5), mtof(root + 7), 1.4 * spb, .24, "bass");
      if (!sparse) { drum(0, "k", .5); drum(5, "k", .35); drum(4, "s", .28); drum(12 / 2, "s", 0); for (let s = 0; s < 8; s++) drum(s, "h", s % 2 ? .12 : .08); }
      for (let i = 0; i < 40; i++) { const a = at(b0) + Math.floor(r() * at(bar)); if (a < pcm.length) pcm[a] += (r() * 2 - 1) * .05; }
    } else if (o.style === "pop") {
      tri.forEach((m) => tone(pcm, at(b0), mtof(m), 3.9 * spb, .07, "pad"));
      for (let s = 0; s < 8; s++) tone(pcm, at(b0 + s * .5), mtof(root + [0, 7, 12, 7][s % 4]), .5 * spb, .22, "bass");
      for (let s = 0; s < 8; s++) pluck(pcm, at(b0 + s * .5), mtof(tri[s % 3] + 12), .5 * spb, .09, r, .992);
      if (!sparse) { drum(0, "k", .55); drum(4, "k", .5); drum(2, "s", .35); drum(6, "s", .35); for (let s = 0; s < 8; s++) drum(s, "h", .12); }
    } else {
      for (let s = 0; s < 8; s++) tri.slice(0, 2).forEach((m) => tone(pcm, at(b0 + s * .5), mtof(m), .45 * spb, .085, "saw"));
      for (let s = 0; s < 8; s++) tone(pcm, at(b0 + s * .5), mtof(root), .45 * spb, .26, "pw");
      if (!sparse) { drum(0, "k", .6); drum(3, "k", .5); drum(2, "s", .45); drum(6, "s", .45); for (let s = 0; s < 8; s++) drum(s, "h", .14); }
    }
  }
  // কণ্ঠ
  if (withVocal) for (const sg of segs) if (sg.kind === "sing") for (const nt of sg.notes!) {
    const t0 = at(nt.beat), dur = Math.max(0.12, nt.beats * spb * 0.97); singSyllable(pcm, t0, dur, mtof(nt.midi), nt.syl, o.voice, r, 0.55);
    noteOut.push({ t: nt.beat * spb, dur, midi: nt.midi });
  }
  // সীমা: সফট-লিমিট + নর্মালাইজ
  let peak = 0; for (let i = 0; i < pcm.length; i++) { pcm[i] = Math.tanh(pcm[i] * 1.1); if (Math.abs(pcm[i]) > peak) peak = Math.abs(pcm[i]); }
  const k = peak > 0 ? 0.89 / peak : 1; for (let i = 0; i < pcm.length; i++) pcm[i] *= k;
  return { pcm, seconds: pcm.length / SR, notes: noteOut, bars: totalBars, lines: lineBeats.map((l) => ({ t: l.beat * spb, dur: l.beats * spb, text: l.text })) };
}

// ---------- WAV ----------
export function encodeWav(pcm: Float32Array, sr = SR): Uint8Array {
  const n = pcm.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))), true);
  return new Uint8Array(buf);
}
