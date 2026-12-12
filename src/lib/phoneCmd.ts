// ফোন-নিয়ন্ত্রণের কমান্ড-পার্সার (বাংলা/ইংরেজি, অফলাইন)। শুধু অফিসিয়াল Android ইনটেন্টের জন্য কাজ ঠিক করে; কিছু চালায় না।
export type PhoneAct =
  | { op: "flash"; on: boolean } | { op: "openApp"; name: string; label: string } | { op: "alarm"; h: number; m: number; label: string }
  | { op: "timer"; sec: number; label: string } | { op: "settings"; kind: string; label: string } | { op: "media"; media: "play" | "pause" | "toggle" | "next" | "prev" };

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
export const asciiDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

/** "সকাল ৭টায়", "রাত ১০:৩০", "7:15 pm", "বিকেল ৫টা" → {h,m} (২৪-ঘণ্টা) অথবা null */
export function parseClock(raw: string): { h: number; m: number } | null {
  const t = asciiDigits(raw.toLowerCase()), mt = t.match(/(\d{1,2})(?:\s*[:.]\s*(\d{2}))?\s*(am|pm|a\.m|p\.m|টা|টায়|ঘটিকা|বাজে)?/);
  if (!mt) return null; let h = +mt[1], m = mt[2] ? +mt[2] : 0; if (h > 24 || m > 59) return null; if (h === 24) h = 0;
  const suffix = mt[3] ?? "", pm = /pm|p\.m/.test(suffix), am = /am|a\.m/.test(suffix);
  const has = (...w: string[]) => w.some((x) => t.includes(x));
  if (pm && h < 12) h += 12; else if (am && h === 12) h = 0;
  else if (!am && !pm) {
    if (has("সকাল", "ভোর") && h === 12) h = 0;
    else if (has("দুপুর")) { if (h < 12 && h <= 4) h += 12; }
    else if (has("বিকাল", "বিকেল", "সন্ধ্যা", "সন্ধ্যে")) { if (h < 12) h += 12; }
    else if (has("রাত")) { if (h === 12) h = 0; else if (h >= 5 && h < 12) h += 12; }
  }
  return { h, m };
}
/** "৫ মিনিট", "১০ সেকেন্ড", "২ ঘণ্টা", "5 minutes", "1 hour 30 minutes" → সেকেন্ড অথবা null */
export function parseDuration(raw: string): number | null {
  const t = asciiDigits(raw.toLowerCase()); let sec = 0, found = false; const re = /(\d+(?:\.\d+)?)\s*(সেকেন্ড|সেকেণ্ড|সেক|second|sec|মিনিট|মিনিটে|min|minute|ঘণ্টা|ঘন্টা|ঘণ্টায়|hour|hr)/g; let m: RegExpExecArray | null;
  while ((m = re.exec(t))) { found = true; const v = parseFloat(m[1]), u = m[2]; sec += /সে|sec/.test(u) ? v : /মিনিট|min/.test(u) ? v * 60 : v * 3600; }
  return found && sec > 0 && sec <= 86400 ? Math.round(sec) : null;
}

const APP_ALIAS: Record<string, string> = {
  "ইউটিউব": "youtube", "ফেসবুক": "facebook", "হোয়াটসঅ্যাপ": "whatsapp", "হোয়াটস অ্যাপ": "whatsapp", "ইনস্টাগ্রাম": "instagram", "গুগল": "google", "ক্রোম": "chrome", "জিমেইল": "gmail", "ম্যাপ": "maps", "মানচিত্র": "maps",
  "ক্যামেরা": "camera", "গ্যালারি": "gallery", "ঘড়ি": "clock", "ক্যালকুলেটর": "calculator", "ক্যালেন্ডার": "calendar", "টেলিগ্রাম": "telegram", "প্লে স্টোর": "play store", "স্পটিফাই": "spotify", "ফোন": "phone", "মেসেজ": "messages", "কনট্যাক্ট": "contacts",
};
const SETTINGS_KINDS: [string[], string, string][] = [
  [["ওয়াইফাই", "ওয়াই-ফাই", "wifi", "wi-fi"], "wifi", "ওয়াই-ফাই সেটিংস"], [["ব্লুটুথ", "bluetooth"], "bluetooth", "ব্লুটুথ সেটিংস"], [["সাউন্ড", "শব্দ", "ভলিউম", "sound", "volume"], "sound", "সাউন্ড সেটিংস"],
  [["ডিসপ্লে", "ব্রাইটনেস", "display", "brightness"], "display", "ডিসপ্লে সেটিংস"], [["ব্যাটারি", "battery"], "battery", "ব্যাটারি"], [["লোকেশন", "location"], "location", "লোকেশন সেটিংস"],
  [["এরোপ্লেন", "ফ্লাইট মোড", "airplane"], "airplane", "এরোপ্লেন মোড সেটিংস"], [["স্টোরেজ", "storage"], "storage", "স্টোরেজ"], [["অ্যাপ", "apps"], "apps", "অ্যাপ সেটিংস"],
];

/** ফোন-কমান্ড চিনতে পারলে {reply, act, ask} ফেরত; নইলে null। alarm/timer অনুমতি চেয়ে (ask) চলবে, বাকিগুলো সরাসরি। */
export function parsePhone(text: string): { reply: string; act: PhoneAct; ask?: boolean } | null {
  const t = text.toLowerCase(), tk = t.split(/\s+/), has = (...w: string[]) => w.some((x) => (/^[a-z0-9]+$/.test(x) ? tk.includes(x) : t.includes(x)));
  // টর্চ
  if (has("টর্চ", "ফ্ল্যাশলাইট", "ফ্ল্যাশ লাইট", "ফ্লাশলাইট", "flashlight", "torch", "flash light")) {
    const off = has("বন্ধ", "নিভাও", "নেভাও", "off", "অফ", "নিভিয়ে"); const on = has("চালু", "জ্বালাও", "জ্বালিয়ে", "অন", "on", "জ্বেলে");
    if (off && !on) return { reply: "টর্চ বন্ধ করছি।", act: { op: "flash", on: false } };
    return { reply: "টর্চ চালু করছি।", act: { op: "flash", on: true } };
  }
  // টাইমার
  if (has("টাইমার", "timer")) { const sec = parseDuration(t); if (!sec) return { reply: "কত সময়ের টাইমার? যেমন বলুন: ৫ মিনিটের টাইমার।", act: { op: "timer", sec: 0, label: "" } }; return { reply: `${fmtDur(sec)}-এর টাইমার সেট করব? ঘড়ি-অ্যাপ খুলবে, সেখানে আপনি নিশ্চিত করবেন।`, act: { op: "timer", sec, label: "জার্ভিস টাইমার" }, ask: true }; }
  // অ্যালার্ম / রিমাইন্ডার
  if (has("অ্যালার্ম", "এলার্ম", "অ্যালার্মে", "alarm", "রিমাইন্ডার", "reminder", "মনে করিয়ে", "ঘুম ভাঙ", "ডেকে দাও")) {
    const dur = parseDuration(t); const reminder = has("রিমাইন্ডার", "reminder", "মনে করিয়ে");
    if (dur && has("পরে", "after", "in ")) return { reply: `${fmtDur(dur)} পরের জন্য টাইমার সেট করব? ঘড়ি-অ্যাপে আপনি নিশ্চিত করবেন।`, act: { op: "timer", sec: dur, label: reminder ? "রিমাইন্ডার" : "জার্ভিস" }, ask: true };
    const c = parseClock(t); if (!c) return { reply: "কখনের জন্য? যেমন বলুন: সকাল ৭টায় অ্যালার্ম দাও।", act: { op: "alarm", h: -1, m: 0, label: "" } };
    const hh = String(c.h % 12 || 12), mm = String(c.m).padStart(2, "0"), ap = c.h < 12 ? "AM" : "PM";
    return { reply: `${hh}:${mm} ${ap}-এ ${reminder ? "রিমাইন্ডার (অ্যালার্ম হিসেবে)" : "অ্যালার্ম"} সেট করব? ঘড়ি-অ্যাপ খুলবে, সেখানে আপনি নিশ্চিত করবেন।`, act: { op: "alarm", h: c.h, m: c.m, label: reminder ? "রিমাইন্ডার" : "জার্ভিস অ্যালার্ম" }, ask: true };
  }
  // মিউজিক নিয়ন্ত্রণ
  if (has("গান", "মিউজিক", "music", "song", "গানটা", "প্লেয়ার")) {
    if (has("পরের", "next", "পরবর্তী", "স্কিপ", "skip")) return { reply: "পরের গান।", act: { op: "media", media: "next" } };
    if (has("আগের", "previous", "পিছনের", "prev")) return { reply: "আগের গান।", act: { op: "media", media: "prev" } };
    if (has("থামাও", "বন্ধ", "pause", "stop", "থামো")) return { reply: "গান থামাচ্ছি।", act: { op: "media", media: "pause" } };
    if (has("চালাও", "চালু", "play", "বাজাও", "শুরু")) return { reply: "গান চালাচ্ছি। (চালু থাকা মিউজিক-অ্যাপে কাজ করে।)", act: { op: "media", media: "play" } };
  }
  // সেটিংস
  if (has("সেটিংস", "settings", "সেটিং")) { for (const [ws, kind, label] of SETTINGS_KINDS) if (has(...ws)) return { reply: `${label} খুলছি।`, act: { op: "settings", kind, label } }; return { reply: "ফোনের সেটিংস খুলছি।", act: { op: "settings", kind: "main", label: "সেটিংস" } }; }
  return null;
}
/** অ্যাপ খোলা: "ইউটিউব খোলো", "open whatsapp" — নিজস্ব স্ক্রিনের নিয়মের পরে ডাকা হয় */
export function parseOpenApp(text: string): { reply: string; act: PhoneAct } | null {
  const t = text.toLowerCase().trim(); const m = t.match(/^(?:ফোনের\s+)?(.+?)\s+(?:অ্যাপ\s+)?(?:খোলো|খুলো|খুলুন|খোল|ওপেন|চালু কর(?:ো|ুন)?|open|launch|start)$/) ?? t.match(/^(?:open|launch|start|খোলো|খুলো|খুলুন|ওপেন)\s+(.+?)(?:\s+(?:অ্যাপ|app))?$/);
  if (!m) return null; let name = m[1].replace(/(?:\s+(?:অ্যাপটা|অ্যাপ|app)|(?<=\S{4})(?:টা|টি))$/, "").trim(); if (name.length < 2) return null;
  const key = Object.keys(APP_ALIAS).find((k) => name === k || name.includes(k)); if (key) name = APP_ALIAS[key];
  return { reply: `${m[1].trim()} খুলছি।`, act: { op: "openApp", name, label: m[1].trim() } };
}
function fmtDur(s: number) { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return [h ? `${h} ঘণ্টা` : "", m ? `${m} মিনিট` : "", x ? `${x} সেকেন্ড` : ""].filter(Boolean).join(" "); }
