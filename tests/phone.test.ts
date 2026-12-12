import assert from "node:assert/strict";
import { parseClock, parseDuration, parsePhone, parseOpenApp } from "../src/lib/phoneCmd";
import { NEEDS_CONSENT, parseCommand } from "../src/lib/jarvis";

(() => {
  const ctx = { projects: [] as { id: string; name: string }[] };
  const eq = (a: any, b: any, m: string) => assert.deepEqual(a, b, m);
  eq(parseClock("সকাল ৭টায় অ্যালার্ম"), { h: 7, m: 0 }, "সকাল ৭");
  eq(parseClock("রাত ১০:৩০ এ"), { h: 22, m: 30 }, "রাত ১০:৩০");
  eq(parseClock("বিকেল ৫টা"), { h: 17, m: 0 }, "বিকেল ৫");
  eq(parseClock("রাত ২টা"), { h: 2, m: 0 }, "রাত ২ = ভোর ২");
  eq(parseClock("দুপুর ১২টা"), { h: 12, m: 0 }, "দুপুর ১২");
  eq(parseClock("7:15 pm"), { h: 19, m: 15 }, "7:15 pm");
  eq(parseClock("12 am"), { h: 0, m: 0 }, "12 am");
  assert.equal(parseClock("কোনো সময় নেই"), null);
  assert.equal(parseDuration("৫ মিনিটের টাইমার"), 300); assert.equal(parseDuration("1 hour 30 minutes"), 5400); assert.equal(parseDuration("১০ সেকেন্ড"), 10); assert.equal(parseDuration("hello"), null);
  // টর্চ: অনুমতি লাগে না
  for (const [s, on] of [["টর্চ জ্বালাও", true], ["টর্চ চালু করো", true], ["টর্চ বন্ধ করো", false], ["flashlight off", false], ["turn on the torch", true], ["ফ্ল্যাশলাইট নিভাও", false]] as [string, boolean][]) {
    const r = parseCommand(s, ctx); assert.equal((r.action as any)?.act?.on, on, s); assert.equal(r.kind, "action", s); }
  // অ্যালার্ম/টাইমার: অনুমতি-চাওয়া (ask), সরাসরি কাজ নয়
  for (const s of ["সকাল ৭টায় অ্যালার্ম দাও", "set alarm for 6:30 am", "রাত ১০টায় রিমাইন্ডার দাও", "৫ মিনিটের টাইমার", "set a timer for 10 minutes", "২০ মিনিট পরে অ্যালার্ম দাও"]) {
    const r = parseCommand(s, ctx); assert.equal(r.kind, "ask", s); assert.ok(r.ask && NEEDS_CONSENT(r.ask) && !r.action, "অনুমতি ছাড়া চালানো যাবে না: " + s); }
  { const r = parseCommand("অ্যালার্ম দাও", ctx); assert.equal(r.kind, "info", "সময় ছাড়া অ্যালার্ম চালু হয় না"); assert.ok(!r.action && !r.ask); }
  const al = (parseCommand("সকাল ৭টায় অ্যালার্ম দাও", ctx).ask as any).act; assert.equal(al.op, "alarm"); assert.equal(al.h, 7);
  // সেটিংস ও মিউজিক
  eq((parseCommand("ওয়াইফাই সেটিংস খোলো", ctx).action as any).act.kind, "wifi", "wifi"); eq((parseCommand("settings open", ctx).action as any).act.kind, "main", "settings");
  eq((parseCommand("পরের গান বাজাও", ctx).action as any).act.media, "next", "next"); eq((parseCommand("গান থামাও", ctx).action as any).act.media, "pause", "pause"); eq((parseCommand("music play", ctx).action as any).act.media, "play", "play");
  // অ্যাপ খোলা
  eq((parseCommand("হোয়াটসঅ্যাপ খোলো", ctx).action as any).act.name, "whatsapp", "whatsapp"); eq((parseCommand("open spotify", ctx).action as any).act.name, "spotify", "spotify"); eq(parseOpenApp("ক্যালকুলেটর খুলো")?.act, { op: "openApp", name: "calculator", label: "ক্যালকুলেটর" }, "calc");
  // পুরোনো কমান্ড ভাঙেনি
  assert.equal((parseCommand("গল্প থেকে ভিডিও বানাও", ctx).action as any)?.t, "story"); assert.equal((parseCommand("৩d চরিত্র", ctx).action as any)?.to, "c3d"); assert.equal(parseCommand("ব্যাকআপ নাও", ctx).action?.t, "selfdev");
  assert.equal(parseCommand("ইউটিউব ম্যানেজার", ctx).kind === "action" && (parseCommand("ইউটিউব ম্যানেজার", ctx).action as any).t, "nav");
  assert.ok(!parsePhone("গল্প থেকে ভিডিও বানাও"), "অন্য কমান্ড ফোন-নিয়মে পড়ে না");
  console.log("✅ ফোন-নিয়ন্ত্রণ টেস্ট পাস (সময়/সময়কাল, টর্চ, অ্যালার্ম/টাইমার অনুমতি, সেটিংস, মিউজিক, অ্যাপ খোলা, পুরোনো কমান্ড)");
})();
