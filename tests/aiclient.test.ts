import assert from "node:assert/strict";
import { askAI, genImage, isConfigured, cleanConfig, trimHistory, Fetcher } from "../src/lib/aiClient";
const mk = (status: number, body: any): Fetcher => async () => ({ ok: status < 400, status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });
(async () => {
  const cfg = cleanConfig({ url: " https://abc.supabase.co/functions/v1/jarvis-ai/ ", anon: " anonkey ", token: "" });
  assert.equal(cfg.url, "https://abc.supabase.co/functions/v1/jarvis-ai"); assert.ok(isConfigured(cfg)); assert.ok(!isConfigured(null)); assert.ok(!isConfigured(cleanConfig({ url: "http://x" })));
  let seen: any; const spy: Fetcher = async (u, init) => { seen = { u, init }; return { ok: true, status: 200, text: async () => JSON.stringify({ reply: " হ্যালো! " }) }; };
  assert.equal(await askAI(cfg, [{ role: "user", content: "হাই" }], "bn", spy), "হ্যালো!");
  assert.equal(seen.init.headers.authorization, "Bearer anonkey"); assert.equal(JSON.parse(seen.init.body).type, "chat"); assert.ok(!JSON.stringify(seen).includes("GEMINI"), "গোপন কী অ্যাপে নেই");
  await assert.rejects(askAI(cleanConfig({}), [{ role: "user", content: "x" }], "bn", spy), /ব্যাকএন্ড সেট করা নেই/);
  await assert.rejects(askAI(cfg, [], "bn", mk(401, { error: "x" })), /anon key/); await assert.rejects(askAI(cfg, [], "bn", mk(404, "nf")), /URL ভুল/); await assert.rejects(askAI(cfg, [], "bn", mk(429, {})), /সীমা শেষ/);
  await assert.rejects(askAI(cfg, [], "bn", mk(502, { error: "মডেল ব্যস্ত" })), /মডেল ব্যস্ত/); await assert.rejects(askAI(cfg, [], "bn", mk(200, "not json")), /পড়া যায়নি/); await assert.rejects(askAI(cfg, [], "bn", mk(200, { reply: " " })), /উত্তর দেয়নি/);
  await assert.rejects(askAI(cfg, [], "bn", async () => { throw new Error("net"); }), /ইন্টারনেট/);
  const img = await genImage(cfg, { prompt: "একটি বিড়াল", style: "কার্টুন", background: "বাগান", scene: "সকাল" }, mk(200, { mime: "image/png", data: "A".repeat(200) })); assert.equal(img.mime, "image/png");
  await assert.rejects(genImage(cfg, { prompt: " ", style: "", background: "", scene: "" }, spy), /বর্ণনা লিখুন/); await assert.rejects(genImage(cfg, { prompt: "x", style: "", background: "", scene: "" }, mk(200, { data: "short" })), /ছবি পাওয়া যায়নি/);
  assert.equal(trimHistory(Array.from({ length: 60 }, (_, i) => ({ role: "user" as const, content: String(i) }))).length, 40);
  console.log("✅ AI ক্লায়েন্ট টেস্ট পাস (কনফিগ, হেডার, গোপন-কী নেই, ত্রুটি-বার্তা, ছবি, ইতিহাস)");
})();

// ---- ডিফল্ট ব্যাকএন্ড: প্রকাশ্য মান থাকবে, গোপন কিছু নয় ----
(async () => {
  const { DEFAULT_AI, isConfigured } = await import("../src/lib/aiClient");
  const a = (await import("node:assert/strict")).default;
  a.ok(isConfigured(DEFAULT_AI)); a.equal(DEFAULT_AI.token, "", "টোকেন কোডে থাকবে না");
  a.match(DEFAULT_AI.url, /^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/jarvis-ai$/); a.match(DEFAULT_AI.anon, /^sb_publishable_/);
  const all = JSON.stringify(DEFAULT_AI); a.ok(!/AIza|sk-ant-|sk-proj-|GOCSPX-|client_secret|service_role/i.test(all), "গোপন কী নেই");
  console.log("✅ aiclient: ডিফল্ট ব্যাকএন্ড (প্রকাশ্য URL/key, টোকেন ফাঁকা)");
})();

// ---- হেডারে বাংলা/ফাঁকা অক্ষর থাকলে পরিষ্কার বার্তা (আসল নেটওয়ার্ক-ত্রুটি নয়) ----
(async () => {
  const { askAI } = await import("../src/lib/aiClient");
  const ok = async () => ({ ok: true, status: 200, text: async () => '{"reply":"ঢাকা"}' });
  const bad = await askAI({ url: "https://a.b/c", anon: "k", token: "বাংলা" }, [{ role: "user", content: "x" }], "bn", ok).catch((e: any) => e.message);
  assert.ok(/APP_TOKEN/.test(String(bad)), "বাংলা টোকেনে স্পষ্ট বার্তা");
  const sp = await askAI({ url: "https://a.b/c", anon: "k", token: "a b" }, [{ role: "user", content: "x" }], "bn", ok).catch((e: any) => e.message);
  assert.ok(/APP_TOKEN/.test(String(sp)), "ফাঁকা থাকলে স্পষ্ট বার্তা");
  const good = await askAI({ url: "https://a.b/c", anon: "sb_k", token: "Abc-123_xyz" }, [{ role: "user", content: "x" }], "bn", ok);
  assert.strictEqual(good, "ঢাকা");
  const down = await askAI({ url: "https://a.b/c", anon: "k", token: "" }, [{ role: "user", content: "x" }], "bn", async () => { throw new Error("Network request failed"); }).catch((e: any) => e.message);
  assert.ok(/Network request failed/.test(String(down)), "আসল কারণ বার্তায় থাকে");
  console.log("✅ হেডার-যাচাই ও ত্রুটি-বার্তা পরীক্ষা পাস");
})();
