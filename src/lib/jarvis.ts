// JARVIS: বাংলা+ইংরেজি কমান্ড বোঝা (অফলাইন, নিয়ম-ভিত্তিক — কোনো ক্লাউড AI নয়)।
// নিরাপত্তা-নিয়ম: মোছা ও শেয়ার করার কাজ কখনো সরাসরি হয় না — আগে "ask" (হ্যাঁ/না) লাগে।
export type Screen = "story" | "hand" | "video" | "library" | "demo" | "home" | "youtube" | "selfdev" | "c3d" | "rig" | "aiimg";
import { PhoneAct, parseOpenApp, parsePhone } from "./phoneCmd";

export type Action =
  | { t: "phone"; act: PhoneAct }                        // ফোন-নিয়ন্ত্রণ; alarm/timer-এ অনুমতি লাগে
  | { t: "nav"; to: Screen }
  | { t: "story"; text?: string }
  | { t: "newProject"; name: string }
  | { t: "openProject"; id: string; name: string }
  | { t: "deleteProject"; id: string; name: string }   // অনুমতি লাগে
  | { t: "shareProject"; id: string; name: string }    // অনুমতি লাগে
  | { t: "changeReq"; text: string }                     // নতুন-ফিচারের অনুরোধ লিখে অনুমোদন; অনুমতি লাগে, অ্যাপের কোড বদলায় না
  | { t: "selfdev"; op: "backup" | "health" | "update" | "restore" }; // restore-এ অনুমতি লাগে; বাকিগুলো কিছু মোছে/বদলায় না
export type Ctx = { projects: { id: string; name: string }[] };
export type Result = { reply: string; action?: Action; ask?: Action; kind: "action" | "ask" | "info" | "unknown" | "greet" | "help" };

export const NEEDS_CONSENT = (a: Action) => a.t === "deleteProject" || a.t === "shareProject" || (a.t === "selfdev" && a.op === "restore") || a.t === "changeReq" || (a.t === "phone" && (a.act.op === "alarm" || a.act.op === "timer"));

const norm = (s: string) => s.toLowerCase().replace(/[।,?!.:;"“”'’‘()\[\]{}\-–—_/\\|*]+/g, " ").replace(/\s+/g, " ").trim();
const tokens = (s: string) => norm(s).split(" ").filter(Boolean);
const WAKE = ["জার্ভিস", "জারভিস", "জার্বিস", "jarvis", "জারবিস", "hey", "হে", "ওহে"];

/** শব্দ-মিল: ল্যাটিন শব্দ হলে পুরো-টোকেন; বাংলা হলে অংশ-মিল (বিভক্তিসহ শব্দ ধরতে) */
function mk(text: string) {
  const t = norm(text), tk = t.split(" ").filter(Boolean);
  const has = (...ws: string[]) => ws.some((w) => (/^[a-z0-9]+$/.test(w) ? tk.includes(w) : t.includes(w)));
  const hasTok = (...ws: string[]) => ws.some((w) => tk.includes(w)); // ছোট বাংলা শব্দ (যেমন "না") শুধু পুরো-শব্দে
  return { t, tk, has, hasTok };
}

const NO_SET = new Set(["না", "নাহ", "নাহ্", "বাদ", "থাক", "থামো", "থামাও", "বন্ধ", "নয়", "cancel", "no", "nope", "stop", "নেভার", "never"]);
const YES_SET = new Set(["হ্যাঁ", "হ্যা", "হাঁ", "হা", "জি", "ঠিক", "আছে", "অবশ্যই", "করো", "করুন", "দাও", "দিন", "মুছো", "মুছে", "মুছুন", "ফেলো", "শেয়ার", "পাঠাও", "yes", "yeah", "yep", "sure", "ok", "okay", "confirm", "do", "it", "please", "প্লিজ", "এটা", "ওটা", "প্রজেক্ট", "project", "delete", "share", "go", "ahead", "হ্যাঁ।", "ইয়েস", "ওকে", "অনুমতি"]);
/** নিরাপদ নিয়ম: "না/বাদ/থামো" থাকলেই না; "হ্যাঁ" বলা তখনই গণ্য যখন পুরো বাক্যটাই সম্মতিসূচক শব্দ — অন্য কমান্ড কখনো "হ্যাঁ" ধরা হয় না */
export function confirmAnswer(text: string): "yes" | "no" | "other" {
  const tk = tokens(text); if (!tk.length) return "other";
  if (tk.some((w) => NO_SET.has(w))) return "no";
  if (tk.length <= 5 && tk.every((w) => YES_SET.has(w))) return "yes";
  return "other";
}

const findProject = (t: string, projects: Ctx["projects"]) => {
  const n = norm(t); let best: Ctx["projects"][0] | null = null, bl = 0;
  for (const p of projects) { const pn = norm(p.name); if (pn.length >= 2 && n.includes(pn) && pn.length > bl) { best = p; bl = pn.length; } }
  return best;
};

export const SAMPLE_STORIES: { title: string; text: string }[] = [
  { title: "টুকাই ও মিনির বৃষ্টির দিন", text: "টুকাই নামের একটি ছেলে আর মিনি নামের একটি মেয়ে বাগানে খেলছিল। হঠাৎ আকাশ কালো হয়ে বৃষ্টি নামল। “দৌড়াও মিনি!” টুকাই বলল। মিনি হেসে বলল, “আমার বৃষ্টিতে ভিজতে ভালো লাগে!” তারপর দুজনে মিলে মাঠে নাচতে লাগল। টুকাই বলল, “চলো, মাকে দেখাই!” তারা দুজনে ঘরের দিকে দৌড়াল।" },
  { title: "রাজুর বাজার", text: "রাজু নামের একটি ছেলে সকালে বাজারে গেল। বাজারে এক ফল বিক্রেতা চেঁচিয়ে ডাকল, “টাটকা আম! টাটকা আম!” রাজু বলল, “কাকু, এক কেজি আমের দাম কত?” বিক্রেতা বলল, “আশি টাকা, বাবা।” রাজু টাকা দিয়ে আম কিনে হাসিমুখে বাড়ি ফিরল।" },
  { title: "দাদুর গল্প", text: "রিনা নামের একটি মেয়ে দাদুর কাছে বসে ছিল। রিনা বলল, “দাদু, একটা গল্প বলো না!” দাদু হেসে বললেন, “আজ শোনাব এক সাহসী খরগোশের কথা।” রিনা মন দিয়ে শুনতে লাগল। গল্প শেষে রিনা হাততালি দিয়ে বলল, “দাদু, তুমি সবচেয়ে ভালো!”" },
];
let storyIdx = 0;

const HELP = "আমি বাংলায় বা ইংরেজিতে বললে এই কাজগুলো করতে পারি: গল্প থেকে কার্টুন ভিডিও (গল্প-মেকার খোলা), হাতে আঁকা ভিডিও, নতুন অ্যানিমেশন প্রজেক্ট, প্রজেক্ট খোলা বা তালিকা, লাইব্রেরি, ডেমো। প্রজেক্ট মোছা বা শেয়ার করতে হলে আগে আপনার অনুমতি চাইব।";

/** মূল কাজ: লেখা → (উত্তর, কাজ বা অনুমতি-চাওয়া) */
export function parseCommand(raw: string, ctx: Ctx): Result {
  let text = raw.trim();
  if (!text) return { reply: "আমি শুনতে পাইনি। আবার বলুন।", kind: "unknown" };
  // wake-word বাদ
  text = tokens(text).filter((w) => !WAKE.includes(w)).join(" ") || text;
  const { t, has } = mk(text), proj = findProject(t, ctx.projects);

  // ---- ফোন-নিয়ন্ত্রণ (টর্চ, অ্যালার্ম, টাইমার, সেটিংস, মিউজিক) ----
  const ph = parsePhone(text);
  if (ph) {
    if (ph.act.op === "alarm" && ph.act.h < 0) return { reply: ph.reply, kind: "info" };
    if (ph.act.op === "timer" && ph.act.sec <= 0) return { reply: ph.reply, kind: "info" };
    return ph.ask ? { reply: ph.reply, ask: { t: "phone", act: ph.act }, kind: "ask" } : { reply: ph.reply, action: { t: "phone", act: ph.act }, kind: "action" };
  }

  // ---- ধ্বংসাত্মক/শেয়ার: সবসময় অনুমতি চেয়ে ----
  if (has("মুছ", "ডিলিট", "delete", "remove", "ফেলে দাও", "ফেলে দিন")) {
    if (has("প্রজেক্ট", "project", "ভিডিও") || proj) {
      if (!proj) return { reply: ctx.projects.length ? `কোন প্রজেক্ট মুছব? নাম বলুন। আছে: ${ctx.projects.slice(0, 5).map((p) => p.name).join(", ")}` : "মোছার মতো কোনো প্রজেক্ট নেই।", kind: "unknown" };
      return { reply: `আপনি কি সত্যিই "${proj.name}" প্রজেক্টটি চিরতরে মুছতে চান? "হ্যাঁ" বললে মুছব, "না" বললে কিছুই হবে না।`, ask: { t: "deleteProject", id: proj.id, name: proj.name }, kind: "ask" };
    }
    return { reply: "আমি কেবল প্রজেক্ট মুছতে পারি, আর তাও আপনার অনুমতি নিয়ে। কোন প্রজেক্ট মুছব?", kind: "unknown" };
  }
  if (has("শেয়ার", "share", "পাঠাও", "পাঠান", "send")) {
    if (!proj) return { reply: ctx.projects.length ? `কোন প্রজেক্ট শেয়ার করব? আছে: ${ctx.projects.slice(0, 5).map((p) => p.name).join(", ")}` : "শেয়ার করার মতো কোনো প্রজেক্ট নেই।", kind: "unknown" };
    return { reply: `"${proj.name}" প্রজেক্টের ফাইল শেয়ার-মেনুতে খুলব। এটা অন্য অ্যাপে যেতে পারে। অনুমতি দিচ্ছেন? "হ্যাঁ" বা "না" বলুন।`, ask: { t: "shareProject", id: proj.id, name: proj.name }, kind: "ask" };
  }

  // ---- নতুন ফিচারের অনুরোধ: লিখে রাখে ও (আপনার "হ্যাঁ"-তে) অনুমোদন করে। কোড নিজে লেখে না; লেখে ডেভেলপমেন্ট-সেশন (এই চ্যাট)
  if (has("নতুন ফিচার", "ফিচার যোগ", "ফিচার বানাও", "ফিচার চাই", "feature add", "add feature", "new feature", "add a feature")) {
    const k = text.search(/[:：]/u), body = (k >= 0 ? text.slice(k + 1) : text.replace(/.*(?:ফিচার(?:\s*যোগ)?(?:\s*করো|\s*করুন|\s*বানাও)?|feature)/iu, "")).trim();
    if (body.length < 6) return { reply: "কোন ফিচার চান? যেমন বলুন: নতুন ফিচার, ৩D-তে নাচ যোগ করো।", kind: "unknown" };
    return { reply: `"${body.slice(0, 120)}" — এই ফিচারের অনুরোধ লিখে রেখে অনুমোদন করব। এতে অ্যাপে কিছু বদলাবে না, কোড আমি নিজে লিখি না। অনুমোদন দিলে ডেভেলপমেন্ট-সেশনে এটা নিয়ে ব্যাকআপ, কোড, টেস্ট ও বিল্ড হবে। অনুমতি দিচ্ছেন? "হ্যাঁ" বললে করব, "না" বললে কিছুই সংরক্ষণ করব না।`, ask: { t: "changeReq", text: body.slice(0, 600) }, kind: "ask" };
  }
  // ---- নিজের অ্যাপের সেবা: মুখে বললেই কাজ হয়। পুনরুদ্ধারে অনুমতি লাগে; আমি অ্যাপের কোড বদলাই না, APK ইনস্টল করি না
  if (has("পুনরুদ্ধার", "রিস্টোর", "restore", "রোলব্যাক", "rollback")) return { reply: "সর্বশেষ ব্যাকআপ থেকে প্রজেক্ট ও নিজের ছবির চরিত্রের ফাইল ফিরিয়ে আনব। আগে বর্তমান অবস্থার আলাদা ব্যাকআপ নেব, ব্যর্থ হলে নিজে ফিরে যাব, কিছু মুছব না। অনুমতি দিচ্ছেন? \"হ্যাঁ\" বললে করব, \"না\" বললে কিছুই হবে না।", ask: { t: "selfdev", op: "restore" }, kind: "ask" };
  if (has("ব্যাকআপ", "backup")) return { reply: "ব্যাকআপ নিচ্ছি।", action: { t: "selfdev", op: "backup" }, kind: "action" };
  if (has("স্বাস্থ্য পরীক্ষা", "হেলথ", "health check", "ক্র্যাশ", "crash", "সমস্যা আছে কি", "বাগ")) return { reply: "অ্যাপের স্বাস্থ্য-পরীক্ষা করছি।", action: { t: "selfdev", op: "health" }, kind: "action" };
  if (has("আপডেট", "update", "নতুন সংস্করণ", "নতুন ভার্সন")) return { reply: "নতুন সংস্করণ আছে কি দেখছি।", action: { t: "selfdev", op: "update" }, kind: "action" };
  if (has("অ্যাপ-সেবা", "অ্যাপ সেবা", "পরিবর্তনের অনুরোধ", "change request", "অ্যাপের ইতিহাস", "self dev", "selfdev", "নিজের অ্যাপ")) return { reply: "অ্যাপ-সেবার পর্দা খুলছি।", action: { t: "nav", to: "selfdev" }, kind: "action" };

  // ---- ইউটিউব: ম্যানেজার-স্ক্রিন খোলে। আপলোড/পরিবর্তন JARVIS নিজে করে না; স্ক্রিনে স্পষ্ট অনুমতি লাগে ----
  if (has("ইউটিউব", "youtube", "আপলোড", "upload", "থাম্বনেইল", "থাম্বনেল", "thumbnail", "সাবস্ক্রাইবার", "subscriber", "চ্যানেল", "channel", "কমেন্ট", "comment", "analytics", "শর্টস", "shorts", "ভিডিও আইডিয়া", "video idea")) {
    return { reply: "ইউটিউব ম্যানেজার খুলছি। সেখানে চ্যানেলের সংখ্যা, আপলোড, মন্তব্য আর আইডিয়া আছে। আপলোডের আগে আপনার স্পষ্ট অনুমতি চাওয়া হবে, আর আমি কিছুই মুছব বা বদলাব না।", action: { t: "nav", to: "youtube" }, kind: "action" };
  }

  // ---- প্রজেক্ট ----
  if (has("প্রজেক্ট", "project", "প্রকল্প") && has("তালিকা", "list", "কী কী", "কি কি", "কয়টি", "কতগুলো", "দেখাও", "দেখি", "বলো", "show") && !has("খোল", "open") && !has("নতুন", "new")) {
    return { reply: ctx.projects.length ? `আপনার ${ctx.projects.length}টি প্রজেক্ট আছে: ${ctx.projects.slice(0, 8).map((p) => p.name).join(", ")}।` : "এখনও কোনো প্রজেক্ট সেভ করা নেই।", kind: "info" };
  }
  if ((has("খোল", "open", "চালু", "দেখাও", "দেখি", "load") && (has("প্রজেক্ট", "project") || proj)) && proj) {
    return { reply: `"${proj.name}" খুলছি।`, action: { t: "openProject", id: proj.id, name: proj.name }, kind: "action" };
  }
  if (has("প্রজেক্ট", "project", "অ্যানিমেশন", "এনিমেশন", "animation", "কার্টুন") && has("নতুন", "new", "বানাও", "বানাও", "তৈরি", "শুরু", "create", "make", "start") && !has("গল্প", "story", "আঁকা", "আঁকার", "ড্রয়িং", "drawing", "ভিডিও থেকে")) {
    const m = text.match(/নাম\s+(.+?)(?:\s+(?:দিয়ে|রাখ|দাও|দিন|এ))?$/u) ?? text.match(/(?:named|called)\s+(.+)$/i);
    const name = (m?.[1] ?? "").trim().replace(/\s+(দিয়ে|রাখো|রাখুন)$/u, "") || "আমার কার্টুন";
    return { reply: `নতুন প্রজেক্ট "${name}" খুলছি। চরিত্র আর পটভূমি লাইব্রেরি থেকে বেছে অ্যানিমেশন বানান।`, action: { t: "newProject", name }, kind: "action" };
  }

  // ---- গল্প ----
  if (has("গল্প", "story")) {
    const idx = text.search(/[:：]|বলছি|শুনুন|এই যে/u);
    const body = idx >= 0 ? text.slice(idx + 1).trim() : "";
    if (body.length >= 25) return { reply: "আপনার গল্প দিয়ে গল্প-মেকার খুলছি। সময় বেছে \"ভিডিও বানান\" চাপুন।", action: { t: "story", text: body }, kind: "action" };
    if (has("শোনা", "দাও", "লেখ", "idea", "আইডিয়া", "নমুনা", "একটা", "sample", "suggest", "give")) {
      const s = SAMPLE_STORIES[storyIdx++ % SAMPLE_STORIES.length];
      return { reply: `একটি নমুনা গল্প "${s.title}" দিয়ে গল্প-মেকার খুলছি। নিজের মতো বদলে নিতে পারেন। (আমি নিজে নতুন গল্প লিখতে পারি না, কারণ ফ্রি অফলাইন লেখক-AI নেই; নমুনা গল্প আছে।)`, action: { t: "story", text: s.text }, kind: "action" };
    }
    return { reply: "গল্প-মেকার খুলছি। গল্প লিখুন বা বলে বলে লিখুন, তারপর ভিডিও বানান।", action: { t: "story" }, kind: "action" };
  }

  // ---- হাতে আঁকা ভিডিও ----
  if (has("আঁকার ভিডিও", "আঁকা ভিডিও", "আকার ভিডিও", "ড্রয়িং", "drawing", "হাতে আঁকা", "স্কেচ", "sketch", "হ্যান্ড", "hand draw")) {
    return { reply: "হাতে আঁকা ভিডিও মেকার খুলছি। গ্যালারি থেকে ছবি বেছে নিন, আমি আঁকার ভিডিও বানিয়ে দেব।", action: { t: "nav", to: "hand" }, kind: "action" };
  }

  // ---- ৩D ও রিগ: "চরিত্র" শব্দ লাইব্রেরির নিয়মে পড়ার আগেই ধরা
  if (has("3d", "৩d", "থ্রিডি", "থ্রি ডি", "৩ ডি", "3 ডি")) return { reply: "৩D চরিত্র খুলছি। ছেলে, মেয়ে, দাদু বা নিজের PNG বেছে ঘোরান, হাঁটা-দৌড় দেখুন, GLB এক্সপোর্ট করুন।", action: { t: "nav", to: "c3d" }, kind: "action" };
  if (has("রিগ", "rig", "হাড়-জয়েন্ট", "জয়েন্ট", "অংশ আলাদা")) return { reply: "রিগ পরীক্ষা খুলছি। চরিত্রের মাথা, ধড়, হাত-পা আলাদা কাটা আর হাড়-জয়েন্ট দেখা যাবে।", action: { t: "nav", to: "rig" }, kind: "action" };
  // ---- অন্যান্য স্ক্রিন ----
  if (has("ভিডিও থেকে", "video to cartoon", "ভিডিও কার্টুন")) return { reply: "ভিডিও থেকে কার্টুন খুলছি।", action: { t: "nav", to: "video" }, kind: "action" };
  if (has("লাইব্রেরি", "library", "ক্যারেক্টার", "চরিত্র", "character", "অ্যাসেট", "asset")) return { reply: "অ্যাসেট লাইব্রেরি খুলছি। নিজের ছবি থেকে চরিত্র যোগ করার বোতামও সেখানে আছে।", action: { t: "nav", to: "library" }, kind: "action" };
  if (has("ডেমো", "demo")) return { reply: "অ্যানিমেশন ডেমো খুলছি।", action: { t: "nav", to: "demo" }, kind: "action" };
  if (has("হোম", "home", "ফিরে যাও", "ফিরে", "মূল পর্দা", "back")) return { reply: "হোমে ফিরছি।", action: { t: "nav", to: "home" }, kind: "action" };

  // ---- AI ছবি তৈরি: কার্টুন-মেকার খোলে (ব্যাকএন্ড সেট থাকলে তবেই ছবি আসে; পর্দা নিজেই সেটআপ বলে) ----
  if (has("ছবি", "image", "picture", "photo", "কার্টুন", "cartoon") && has("তৈরি", "বানাও", "বানিয়ে", "generate", "create", "make", "আঁক", "draw")) {
    return { reply: "AI কার্টুন মেকার খুলছি। বর্ণনা লিখে স্টাইল বেছে নিন। ছবি তৈরির জন্য AI ব্যাকএন্ড সেট থাকতে হয়।", action: { t: "nav", to: "aiimg" }, kind: "action" };
  }

  { const oa = parseOpenApp(text); if (oa) return { reply: oa.reply, action: { t: "phone", act: oa.act }, kind: "action" }; }

  if (has("সাহায্য", "help", "কী করতে পারো", "কি করতে পারো", "কী পারো", "what can you do")) return { reply: HELP, kind: "help" };
  if (has("হ্যালো", "hello", "hi", "নমস্কার", "সুপ্রভাত", "কেমন আছ", "হাই")) return { reply: "নমস্কার! আমি জার্ভিস। কী বানাতে চান? গল্প, হাতে আঁকা ভিডিও, নাকি নতুন অ্যানিমেশন?", kind: "greet" };
  if (has("ধন্যবাদ", "thanks", "thank")) return { reply: "আপনাকে স্বাগত! আর কী করব?", kind: "greet" };

  return { reply: "বুঝতে পারিনি। যেমন বলতে পারেন: \"গল্প থেকে ভিডিও বানাও\", \"হাতে আঁকা ভিডিও\", \"নতুন অ্যানিমেশন\", \"আমার প্রজেক্ট দেখাও\" বা \"সাহায্য\"।", kind: "unknown" };
}

/** অনেকগুলো শোনা-বিকল্প থেকে প্রথমটি যেটা চেনা যায় */
export function parseBest(alts: string[], ctx: Ctx): { text: string; res: Result } {
  let first: { text: string; res: Result } | null = null;
  for (const a of alts) { const r = parseCommand(a, ctx); first ??= { text: a, res: r }; if (r.kind !== "unknown") return { text: a, res: r }; }
  return first ?? { text: "", res: parseCommand("", ctx) };
}
