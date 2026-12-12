// Edge Function-এর লজিক: Deno-র বদলে ছোট শিম দিয়ে handler সরাসরি চালিয়ে পরীক্ষা (আসল Gemini ডাকা হয় না — fetch নকল)।
import assert from "node:assert/strict";
const E: Record<string, string> = { JARVIS_AI_TEST: "1", GEMINI_API_KEY: "test-gemini-key", APP_ALLOWED_KEYS: "sb_publishable_AAA, sb_publishable_BBB", RATE_LIMIT_PER_MIN: "6" };
(globalThis as any).Deno = { env: { get: (k: string) => E[k] }, serve: () => {} };
let calls: any[] = [], next: () => { status: number; body: any } = () => ({ status: 200, body: {} });
(globalThis as any).fetch = async (url: string, init: any) => { calls.push({ url, init }); const r = next(); return { ok: r.status < 400, status: r.status, text: async () => JSON.stringify(r.body) }; };
(async () => {
  const { handler, authorize } = await import("../supabase/functions/jarvis-ai/index");
  const req = (body: any, h: Record<string, string> = {}, method = "POST") => new Request("https://x.supabase.co/functions/v1/jarvis-ai", { method, headers: { "content-type": "application/json", authorization: "Bearer sb_publishable_AAA", "x-forwarded-for": "1.1.1." + Math.floor(Math.random() * 250), ...h }, body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined });
  const J = async (r: Response) => ({ s: r.status, j: await r.json() });
  const gem = (t: string) => ({ candidates: [{ content: { parts: [{ text: t }] } }] });
  // অনুমতি
  assert.equal((await J(await handler(req({ type: "chat" }, { authorization: "Bearer wrong" })))).s, 401); assert.equal((await J(await handler(req({ type: "chat" }, { authorization: "" })))).s, 401);
  next = () => ({ status: 200, body: gem("নমস্কার!") });
  let r = await J(await handler(req({ type: "chat", lang: "bn", messages: [{ role: "user", content: "হাই" }] }, { authorization: "", apikey: "sb_publishable_BBB" }))); assert.equal(r.s, 200); assert.equal(r.j.reply, "নমস্কার!"); // apikey হেডারও চলে, দ্বিতীয় কী চলে
  assert.equal(calls[0].init.headers["x-goog-api-key"], "test-gemini-key"); assert.ok(calls[0].url.includes("gemini-2.5-flash:generateContent")); assert.ok(!calls[0].url.includes("test-gemini-key"), "কী URL-এ নয়");
  assert.ok(!JSON.stringify(r.j).includes("test-gemini-key"), "উত্তরে গোপন কী নেই");
  // ভাষা: সিস্টেম-নির্দেশ
  for (const [l, w] of [["hi", "Hindi"], ["en", "English"], ["bn", "Bengali"], ["zzz", "same language"]]) { calls = []; await handler(req({ type: "chat", lang: l, messages: [{ role: "user", content: "x" }] })); assert.ok(JSON.parse(calls[0].init.body).systemInstruction.parts[0].text.includes(w), "lang " + l); }
  // হিন্দি/বাংলা টেক্সট অক্ষত যায়; পরপর একই role একত্র; model-দিয়ে-শুরু বাদ
  calls = []; await handler(req({ type: "chat", messages: [{ role: "assistant", content: "আগের" }, { role: "user", content: "नमस्ते" }, { role: "user", content: "আপনি কেমন আছেন?" }] }));
  const sent = JSON.parse(calls[0].init.body).contents; assert.equal(sent.length, 1); assert.equal(sent[0].role, "user"); assert.ok(sent[0].parts[0].text.includes("नमस्ते") && sent[0].parts[0].text.includes("কেমন"));
  // যাচাই
  const bad = async (body: any, st: number, h: Record<string, string> = {}) => assert.equal((await J(await handler(req(body, h)))).s, st, JSON.stringify(body).slice(0, 60));
  await bad({ type: "chat", messages: [] }, 400); await bad({ type: "chat" }, 400); await bad({ type: "chat", messages: [{ role: "assistant", content: "x" }] }, 400); await bad({ type: "nope" }, 400); await bad("not json", 400); await bad("[]", 400);
  await bad({ type: "image", prompt: "  " }, 400); await bad({ type: "chat", messages: [{ role: "user", content: "x".repeat(70000) }] }, 413); await bad({ type: "chat" }, 415, { "content-type": "text/plain" });
  assert.equal((await handler(req(null, {}, "GET"))).status, 405); assert.equal((await handler(req(null, {}, "OPTIONS"))).status, 204);
  // ছবি
  next = () => ({ status: 200, body: { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "QUJD".repeat(50) } }] } }] } });
  calls = []; r = await J(await handler(req({ type: "image", prompt: "ধানক্ষেতে ঘুড়ি", style: "২D", background: "গ্রাম", scene: "সকাল" }))); assert.equal(r.s, 200); assert.equal(r.j.mime, "image/png"); assert.ok(JSON.parse(calls[0].init.body).contents[0].parts[0].text.includes("ধানক্ষেতে"));
  next = () => ({ status: 200, body: { candidates: [{ content: { parts: [{ text: "দুঃখিত" }] } }] } }); assert.equal((await J(await handler(req({ type: "image", prompt: "x" })))).s, 502);
  // Gemini ত্রুটি-ম্যাপিং
  next = () => ({ status: 429, body: { error: { message: "quota" } } }); r = await J(await handler(req({ type: "chat", messages: [{ role: "user", content: "x" }] }))); assert.equal(r.s, 429); assert.ok(r.j.error.includes("সীমা"));
  next = () => ({ status: 400, body: { error: { message: "API key not valid" } } }); r = await J(await handler(req({ type: "chat", messages: [{ role: "user", content: "x" }] }))); assert.equal(r.s, 502); assert.ok(r.j.error.includes("GEMINI_API_KEY"));
  next = () => ({ status: 200, body: { candidates: [], promptFeedback: { blockReason: "SAFETY" } } }); r = await J(await handler(req({ type: "chat", messages: [{ role: "user", content: "x" }] }))); assert.equal(r.s, 502); assert.ok(r.j.error.includes("নিরাপত্তা"));
  // APP_TOKEN
  E.APP_TOKEN = "sekret"; assert.equal((await J(await handler(req({ type: "chat", messages: [{ role: "user", content: "x" }] })))).s, 401); next = () => ({ status: 200, body: gem("ok") }); assert.equal((await J(await handler(req({ type: "chat", messages: [{ role: "user", content: "x" }] }, { "x-app-token": "sekret" })))).s, 200); delete E.APP_TOKEN;
  // হার-সীমা (একই IP)
  let last = 0; for (let i = 0; i < 8; i++) last = (await handler(req({ type: "chat", messages: [{ role: "user", content: "x" }] }, { "x-forwarded-for": "9.9.9.9" }))).status; assert.equal(last, 429, "হার-সীমা");
  // কী না থাকলে সৎ ত্রুটি
  delete E.APP_ALLOWED_KEYS; assert.equal(authorize(req({}) as any).ok, false); E.APP_ALLOWED_KEYS = "sb_publishable_AAA"; const k = E.GEMINI_API_KEY; delete E.GEMINI_API_KEY; assert.equal((await J(await handler(req({ type: "chat", messages: [{ role: "user", content: "x" }] }, { "x-forwarded-for": "7.7.7.7" })))).s, 500); E.GEMINI_API_KEY = k;
  console.log("✅ Edge Function টেস্ট পাস (অনুমতি, ভাষা bn/hi/en, যাচাই, ছবি, Gemini ত্রুটি, টোকেন, হার-সীমা, গোপন-কী ফাঁস নেই)");
})();
