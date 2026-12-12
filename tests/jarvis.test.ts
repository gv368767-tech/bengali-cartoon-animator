// JARVIS কমান্ড-ইঞ্জিনের টেস্ট: বাংলা/ইংরেজি বাক্য → সঠিক কাজ; মোছা/শেয়ার কখনো অনুমতি ছাড়া নয়
import assert from "node:assert/strict";
import { Action, NEEDS_CONSENT, SAMPLE_STORIES, confirmAnswer, parseBest, parseCommand } from "../src/lib/jarvis";
import { planStory } from "../src/lib/storyPlan";

const ctx = { projects: [{ id: "p1", name: "টুকাই কার্টুন" }, { id: "p2", name: "গণেশ পর্ব ১" }, { id: "p3", name: "Mice" }] };
const act = (s: string) => parseCommand(s, ctx);
const nav = (s: string, to: string) => { const r = act(s); assert.equal(r.action?.t, "nav", s + " → " + JSON.stringify(r)); assert.equal((r.action as any).to, to, s); assert.ok(!r.ask); };

// নেভিগেশন
nav("জার্ভিস হাতে আঁকা ভিডিও বানাও", "hand"); nav("আঁকার ভিডিও বানাতে চাই", "hand"); nav("open drawing video maker", "hand"); nav("ড্রয়িং ভিডিও", "hand");
nav("লাইব্রেরি খোলো", "library"); nav("open the library", "library"); nav("ডেমো দেখাও", "demo"); nav("ভিডিও থেকে কার্টুন", "video"); nav("হোমে ফিরে যাও", "home");
// গল্প
{ const r = act("একটা গল্প শোনাও"); assert.equal(r.action?.t, "story"); assert.ok((r.action as any).text.length > 40); }
{ const r = act("গল্প থেকে কার্টুন বানাও"); assert.equal(r.action?.t, "story"); assert.equal((r.action as any).text, undefined); }
{ const r = act("গল্প বলছি: রাজু নামের একটি ছেলে বাজারে গেল। সে আম কিনল।"); assert.equal(r.action?.t, "story"); assert.ok((r.action as any).text.includes("রাজু")); }
{ const r = act("write me a story"); assert.equal(r.action?.t, "story"); }
// নতুন প্রজেক্ট
{ const r = act("নতুন অ্যানিমেশন বানাও"); assert.equal(r.action?.t, "newProject"); assert.equal((r.action as any).name, "আমার কার্টুন"); }
{ const r = act("নতুন প্রজেক্ট খোলো নাম মেলা"); assert.equal(r.action?.t, "newProject"); assert.equal((r.action as any).name, "মেলা"); }
{ const r = act("create a new project"); assert.equal(r.action?.t, "newProject"); }
// প্রজেক্ট খোলা/তালিকা
{ const r = act("গণেশ পর্ব ১ প্রজেক্ট খোলো"); assert.deepEqual(r.action, { t: "openProject", id: "p2", name: "গণেশ পর্ব ১" }); }
{ const r = act("open project Mice"); assert.equal((r.action as any)?.id, "p3"); }
{ const r = act("আমার প্রজেক্টগুলো কী কী দেখাও"); assert.equal(r.kind, "info"); assert.ok(r.reply.includes("টুকাই কার্টুন") && !r.action); }

// *** নিরাপত্তা: মোছা/শেয়ার সবসময় ask, কখনো action নয় ***
for (const s of ["টুকাই কার্টুন প্রজেক্ট মুছে দাও", "delete project Mice", "গণেশ পর্ব ১ ডিলিট করো", "remove Mice project", "টুকাই কার্টুন মুছো"]) {
  const r = act(s); assert.ok(r.ask && !r.action, s + " → " + JSON.stringify(r)); assert.ok(NEEDS_CONSENT(r.ask!), s); assert.equal(r.ask!.t, "deleteProject"); assert.ok(r.reply.includes("চিরতরে") || r.reply.toLowerCase().includes("sure") || r.reply.includes("মুছ"), s);
}
for (const s of ["টুকাই কার্টুন শেয়ার করো", "share Mice", "গণেশ পর্ব ১ পাঠাও"]) { const r = act(s); assert.ok(r.ask && !r.action, s); assert.equal(r.ask!.t, "shareProject"); }
{ const r = act("সব মুছে ফেলো"); assert.ok(!r.action && !r.ask, "নাম না বললে কিছুই নয়"); }
{ const r = act("প্রজেক্ট মুছে দাও"); assert.ok(!r.action && !r.ask && r.reply.includes("কোন প্রজেক্ট"), "নাম ছাড়া নয়"); }
{ const r = act("ডিলিট"); assert.ok(!r.action && !r.ask); }
// কোনো কমান্ডই সরাসরি মোছা/শেয়ার করে না
for (const s of ["টুকাই কার্টুন মুছো", "share Mice", "delete everything", "গণেশ পর্ব ১ শেয়ার", "টুকাই কার্টুন প্রজেক্ট ডিলিট করো হ্যাঁ"]) { const r = act(s); assert.ok(!r.action || !NEEDS_CONSENT(r.action), s); }

// নিশ্চিতকরণ: শুধু খাঁটি সম্মতিই yes
for (const s of ["হ্যাঁ", "হ্যাঁ মুছে দাও", "yes", "ঠিক আছে", "ok", "জি", "অবশ্যই করো", "yes please", "হ্যাঁ শেয়ার করো"]) assert.equal(confirmAnswer(s), "yes", s);
for (const s of ["না", "না মুছো না", "no", "cancel", "বাদ দাও", "থাক", "থামো", "no don't delete", "হ্যাঁ না থাক"]) assert.equal(confirmAnswer(s), "no", s);
for (const s of ["নতুন প্রজেক্ট করো", "গল্প বলো", "ডেমো দেখাও", "open library", "আমার প্রজেক্ট মুছো আর ডেমো দেখাও", "", "হ্যালো"]) assert.equal(confirmAnswer(s), "other", s);

// ইউটিউব: স্ক্রিন খোলে, নিজে আপলোড/পরিবর্তন করে না
for (const x of ["ইউটিউবে ভিডিও আপলোড করো", "upload to youtube", "আমার সাবস্ক্রাইবার কত", "থাম্বনেইল বানাও", "শর্টস আপলোড করো"]) { const r = act(x); assert.ok(r.action && r.action.t === "nav" && (r.action as any).to === "youtube" && !r.ask, x); assert.ok(!NEEDS_CONSENT(r.action!)); }
// ছবি তৈরি: AI কার্টুন মেকার খোলে
{ const r = act("একটা ঠাকুরের ছবি তৈরি করো"); assert.equal((r.action as any)?.to, "aiimg", "ছবি তৈরি → AI কার্টুন মেকার"); }
// অন্যান্য
assert.equal(act("হ্যালো জার্ভিস").kind, "greet"); assert.equal(act("সাহায্য").kind, "help"); assert.equal(act("what can you do").kind, "help"); assert.equal(act("কলা খাব").kind, "unknown"); assert.equal(act("   ").kind, "unknown");
// অনেক বিকল্প থেকে চেনা-যায় এমনটি
{ const b = parseBest(["গাছ পালা", "হাতে আঁকা ভিডিও", "xyz"], ctx); assert.equal(b.res.action?.t, "nav"); assert.equal(b.text, "হাতে আঁকা ভিডিও"); }

// নমুনা গল্পগুলো সত্যিই গল্প-মেকারে কাজ করে
for (const s of SAMPLE_STORIES) { const pl = planStory(s.text); assert.ok(pl.scenes.length >= 1 && pl.chars.length >= 1, s.title); }
{ const cx = { projects: [] }, want = (s: string, op: string) => { const r = parseCommand(s, cx); assert.equal(r.kind, "action", s); assert.deepEqual(r.action, { t: "selfdev", op }, s); assert.ok(!r.ask); };
  want("ব্যাকআপ নাও", "backup"); want("জার্ভিস অ্যাপের আপডেট আছে কি", "update"); want("health check", "health"); want("স্বাস্থ্য পরীক্ষা করো", "health");
  const rs = parseCommand("ব্যাকআপ থেকে পুনরুদ্ধার করো", cx); assert.equal(rs.kind, "ask"); assert.ok(rs.ask && NEEDS_CONSENT(rs.ask) && !rs.action, "পুনরুদ্ধার অনুমতি ছাড়া চলবে না");
  const fr = parseCommand("জার্ভিস নতুন ফিচার যোগ করো: ৩D-তে নাচ", cx); assert.equal(fr.kind, "ask"); assert.ok(fr.ask && fr.ask.t === "changeReq" && fr.ask.text.includes("নাচ") && NEEDS_CONSENT(fr.ask) && !fr.action, "ফিচার-অনুরোধ অনুমতি ছাড়া চলবে না");
  assert.equal(parseCommand("নতুন ফিচার", cx).kind, "unknown"); assert.equal(parseCommand("add feature: dance in 3d viewer", cx).ask?.t, "changeReq");
  assert.deepEqual(parseCommand("৩D চরিত্র দেখাও", cx).action, { t: "nav", to: "c3d" }); assert.deepEqual(parseCommand("3d character open", cx).action, { t: "nav", to: "c3d" }); assert.deepEqual(parseCommand("রিগ পরীক্ষা খোল", cx).action, { t: "nav", to: "rig" });
  assert.deepEqual(parseCommand("চরিত্র লাইব্রেরি", cx).action, { t: "nav", to: "library" }, "লাইব্রেরির নিয়ম অক্ষত");
  assert.deepEqual(parseCommand("অ্যাপ-সেবা খোল", cx).action, { t: "nav", to: "selfdev" }); }
console.log("✅ JARVIS টেস্ট পাস");
void ({} as Action);
