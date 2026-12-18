// ABCD গান: ঐতিহ্যবাহী ABC-গানের সুর (পাবলিক ডোমেইন) → সময়-তালিকা + মিউজিক-বক্স সুরের PCM। সম্পূর্ণ অফলাইন, কোনো AI নয়।
import { SR, mtof } from "./engine";
export const BEAT = 0.6;   // এক বিট = ০.৬ সেকেন্ড (≈১০০ BPM)
export const LETTERS: { l: string; w: string; bn: string; e: string }[] = [
  { l: "A", w: "Apple", bn: "আপেল", e: "🍎" }, { l: "B", w: "Ball", bn: "বল", e: "⚽" }, { l: "C", w: "Cat", bn: "বিড়াল", e: "🐱" }, { l: "D", w: "Dog", bn: "কুকুর", e: "🐶" },
  { l: "E", w: "Egg", bn: "ডিম", e: "🥚" }, { l: "F", w: "Fish", bn: "মাছ", e: "🐟" }, { l: "G", w: "Goat", bn: "ছাগল", e: "🐐" }, { l: "H", w: "Hat", bn: "টুপি", e: "🎩" },
  { l: "I", w: "Ice-cream", bn: "আইসক্রিম", e: "🍦" }, { l: "J", w: "Jeep", bn: "জিপ", e: "🚙" }, { l: "K", w: "Key", bn: "চাবি", e: "🔑" }, { l: "L", w: "Lion", bn: "সিংহ", e: "🦁" },
  { l: "M", w: "Mango", bn: "আম", e: "🥭" }, { l: "N", w: "Nut", bn: "বাদাম", e: "🥜" }, { l: "O", w: "Orange", bn: "কমলা", e: "🍊" }, { l: "P", w: "Parrot", bn: "টিয়া", e: "🦜" },
  { l: "Q", w: "Queen", bn: "রানি", e: "👸" }, { l: "R", w: "Rabbit", bn: "খরগোশ", e: "🐰" }, { l: "S", w: "Sun", bn: "সূর্য", e: "☀️" }, { l: "T", w: "Tiger", bn: "বাঘ", e: "🐯" },
  { l: "U", w: "Umbrella", bn: "ছাতা", e: "☂️" }, { l: "V", w: "Van", bn: "ভ্যান", e: "🚐" }, { l: "W", w: "Watch", bn: "ঘড়ি", e: "⌚" }, { l: "X", w: "X-mas tree", bn: "বড়দিনের গাছ", e: "🎄" },
  { l: "Y", w: "Yacht", bn: "নৌকা", e: "⛵" }, { l: "Z", w: "Zebra", bn: "জেব্রা", e: "🦓" },
];
export type Ev = { t: number; dur: number; midi: number; letter: number; label: string };
// [লেখা, নোট (MIDI), বিট, অক্ষর-সূচক (না থাকলে -1)]
const SEQ: [string, number, number][] = [
  ["A", 60, 1], ["B", 60, 1], ["C", 67, 1], ["D", 67, 1], ["E", 69, 1], ["F", 69, 1], ["G", 67, 2],
  ["H", 65, 1], ["I", 65, 1], ["J", 64, 1], ["K", 64, 1], ["L", 62, 0.5], ["M", 62, 0.5], ["N", 62, 0.5], ["O", 62, 0.5], ["P", 60, 2],
  ["Q", 67, 1], ["R", 67, 1], ["S", 65, 2], ["T", 64, 1], ["U", 64, 1], ["V", 62, 2],
  ["W", 67, 1], ["X", 65, 1], ["Y", 64, 1], ["and", 64, 0.5], ["Z", 62, 2],
  ["Now", 60, 1], ["I", 60, 1], ["know", 67, 1], ["my", 67, 1], ["A", 69, 1], ["B", 69, 1], ["Cs", 67, 2],
  ["Next", 65, 1], ["time", 65, 1], ["won't", 64, 1], ["you", 64, 1], ["sing", 62, 1], ["with", 62, 1], ["me", 60, 2],
];
export function timeline(): Ev[] {
  let t = 0, inAlpha = true; const out: Ev[] = [];
  for (const [label, midi, beats] of SEQ) {
    if (label === "Now") inAlpha = false;
    const letter = inAlpha && label.length === 1 ? label.charCodeAt(0) - 65 : -1;
    out.push({ t, dur: beats * BEAT, midi, letter, label }); t += beats * BEAT;
  }
  return out;
}
export function totalSeconds(): number { const e = timeline(), l = e[e.length - 1]; return l.t + l.dur + 0.8; }
export function renderAbc(): Float32Array {
  const ev = timeline(), n = Math.ceil(totalSeconds() * SR), y = new Float32Array(n);
  for (const e of ev) {
    const f = mtof(e.midi), len = Math.min(n - Math.floor(e.t * SR), Math.floor((e.dur + 0.5) * SR)), a0 = Math.floor(e.t * SR);
    for (let i = 0; i < len; i++) {
      const t = i / SR, env = (1 - Math.exp(-t * 220)) * Math.exp(-t * 2.6), w = 2 * Math.PI * f * t;
      y[a0 + i] += env * (0.5 * Math.sin(w) + 0.18 * Math.sin(2 * w) + 0.07 * Math.sin(3 * w));
      if (i < SR * 0.25 && e.label !== "and") { const e2 = (1 - Math.exp(-t * 120)) * Math.exp(-t * 6); y[a0 + i] += 0.16 * e2 * Math.sin(w / 2); }   // নরম নিচু সুর
    }
  }
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(y[i])); const g = pk > 0 ? 0.85 / pk : 1; for (let i = 0; i < n; i++) y[i] *= g; return y;
}
/** সময় (সেকেন্ড) → এখন যে ইভেন্ট চলছে তার সূচক (-1 = শুরুর আগে/শেষে) */
export function eventAt(t: number, ev: Ev[] = timeline()): number { for (let i = ev.length - 1; i >= 0; i--) if (t >= ev[i].t) return t < ev[i].t + ev[i].dur + 0.35 ? i : -1; return -1; }
