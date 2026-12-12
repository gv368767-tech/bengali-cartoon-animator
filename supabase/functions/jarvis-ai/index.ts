// J.A.R.V.I.S AI ব্যাকএন্ড — Supabase Edge Function "jarvis-ai" (Deno)।
// বাংলা / হিন্দি / ইংরেজি টেক্সট কমান্ড; চ্যাট + কার্টুন-ছবি। LLM-এর গোপন কী শুধু Supabase Secrets-এ।
//
// Secrets (সব `supabase secrets set` বা Dashboard → Edge Functions → Secrets):
//   GEMINI_API_KEY      (বাধ্যতামূলক)  Google AI Studio কী
//   APP_ALLOWED_KEYS    (প্রস্তাবিত)    অ্যাপ যে Supabase publishable/anon key পাঠাবে (একাধিক হলে কমা দিয়ে)
//   APP_TOKEN           (ঐচ্ছিক)       দ্বিতীয় গোপন টোকেন; সেট করলে অ্যাপকে x-app-token পাঠাতে হবে
//   GEMINI_CHAT_MODEL   (ঐচ্ছিক, ডিফল্ট gemini-2.5-flash)
//   GEMINI_IMAGE_MODEL  (ঐচ্ছিক, ডিফল্ট gemini-2.5-flash-image)
//   RATE_LIMIT_PER_MIN  (ঐচ্ছিক, ডিফল্ট 20)  প্রতি IP/মিনিট (এই ইনস্ট্যান্সে সর্বোচ্চ)
// ডিপ্লয়: `supabase functions deploy jarvis-ai --no-verify-jwt` (নতুন publishable key JWT নয়, তাই যাচাই নিচের কোডে হয়)।

const env = (k: string, d = "") => (globalThis as any).Deno?.env.get(k) ?? d;
const CHAT_MODEL = () => env("GEMINI_CHAT_MODEL", "gemini-2.5-flash");
const IMAGE_MODEL = () => env("GEMINI_IMAGE_MODEL", "gemini-2.5-flash-image");
const MAX_BODY = 64 * 1024, MAX_MSGS = 30, MAX_MSG_CHARS = 4000, MAX_PROMPT = 800;

const CORS: Record<string, string> = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, apikey, x-app-token, content-type", "access-control-allow-methods": "POST, OPTIONS" };
const json = (o: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", ...CORS, ...extra } });

/** সময়-নিরপেক্ষ তুলনা (টাইমিং-আক্রমণ এড়াতে) */
function safeEq(a: string, b: string): boolean { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

/** অ্যাপ-অনুমতি: Authorization: Bearer <key> বা apikey: <key> অবশ্যই অনুমোদিত কী-এর একটি হতে হবে। */
export function authorize(req: Request): { ok: true } | { ok: false; status: number; error: string } {
  const allowed = (env("APP_ALLOWED_KEYS") || env("SUPABASE_ANON_KEY")).split(",").map((s) => s.trim()).filter(Boolean);
  if (!allowed.length) return { ok: false, status: 500, error: "সার্ভারে APP_ALLOWED_KEYS সেট করা নেই।" };
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim(), apikey = (req.headers.get("apikey") ?? "").trim();
  if (!allowed.some((k) => (bearer && safeEq(bearer, k)) || (apikey && safeEq(apikey, k)))) return { ok: false, status: 401, error: "অনুমতি নেই (ভুল বা অনুপস্থিত key)।" };
  const tok = env("APP_TOKEN"); if (tok && !safeEq((req.headers.get("x-app-token") ?? "").trim(), tok)) return { ok: false, status: 401, error: "অনুমতি নেই (ভুল টোকেন)।" };
  return { ok: true };
}

// ---- সরল হার-সীমা (প্রতি IP, প্রতি ইনস্ট্যান্স; সম্পূর্ণ গ্যারান্টি নয় — Google AI Studio-তেও কোটা রাখুন)
const hits = new Map<string, number[]>();
function limited(ip: string): number {
  const lim = Math.max(1, parseInt(env("RATE_LIMIT_PER_MIN", "20")) || 20), now = Date.now(), arr = (hits.get(ip) ?? []).filter((t) => now - t < 60000);
  if (arr.length >= lim) { hits.set(ip, arr); return Math.ceil((60000 - (now - arr[0])) / 1000); }
  arr.push(now); hits.set(ip, arr); if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60000)) hits.delete(k);
  return 0;
}

type Lang = "bn" | "hi" | "en" | "auto";
const normLang = (l: unknown): Lang => (l === "bn" || l === "hi" || l === "en" ? l : "auto");
const SYSTEM = (lang: Lang) => {
  const base = `You are J.A.R.V.I.S, a friendly, capable assistant inside the "Bengali Cartoon Studio" Android app. Answers may be read aloud, so keep them short, clear and speakable (no markdown tables, no emojis). Be honest: if unsure, say so. You cannot operate the phone yourself — the app handles phone actions (torch, alarms, apps) separately; never claim you did them. Refuse requests for harmful or illegal help politely.`;
  const l = lang === "bn" ? "Reply in natural, simple Bengali (বাংলা)." : lang === "hi" ? "Reply in simple Hindi (हिन्दी)." : lang === "en" ? "Reply in clear English." : "Reply in the same language the user writes in (Bengali, Hindi or English). If the language is unclear, use simple Bengali.";
  return `${base} ${l}`;
};

async function gemini(model: string, body: unknown): Promise<any> {
  const key = env("GEMINI_API_KEY"); if (!key) throw Object.assign(new Error("সার্ভারে GEMINI_API_KEY সেট করা নেই।"), { status: 500 });
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 55000);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body) });
    const txt = await r.text(); let j: any = {}; try { j = JSON.parse(txt); } catch { /* */ }
    if (!r.ok) { const m = String(j?.error?.message ?? ""); throw Object.assign(new Error(r.status === 429 ? "AI-এর বিনামূল্যের সীমা শেষ। কিছুক্ষণ পরে চেষ্টা করুন।" : r.status === 400 && /API key/i.test(m) ? "GEMINI_API_KEY ঠিক নয়।" : r.status === 404 ? `মডেল "${model}" পাওয়া যায়নি।` : (m || `AI সেবা ত্রুটি (${r.status})`)), { status: r.status === 429 ? 429 : 502 }); }
    return j;
  } catch (e: any) { if (e?.name === "AbortError") throw Object.assign(new Error("AI সাড়া দিতে দেরি করেছে।"), { status: 504 }); throw e; }
  finally { clearTimeout(timer); }
}
const clean = (s: unknown, n: number) => String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, n);

async function chat(b: any): Promise<Response> {
  if (!Array.isArray(b.messages) || !b.messages.length) return json({ error: "messages (বার্তার তালিকা) লাগবে।" }, 400);
  const msgs = b.messages.slice(-MAX_MSGS).map((m: any) => ({ role: m?.role === "assistant" ? "model" : "user", text: clean(m?.content, MAX_MSG_CHARS) })).filter((m: any) => m.text);
  if (!msgs.length) return json({ error: "বার্তা ফাঁকা।" }, 400); if (msgs[msgs.length - 1].role !== "user") return json({ error: "শেষ বার্তা ব্যবহারকারীর হতে হবে।" }, 400);
  // Gemini-র নিয়ম: user দিয়ে শুরু, পরপর একই role একত্র
  const contents: { role: string; parts: { text: string }[] }[] = []; for (const m of msgs) { const last = contents[contents.length - 1]; if (last && last.role === m.role) last.parts[0].text += "\n" + m.text; else contents.push({ role: m.role, parts: [{ text: m.text }] }); }
  while (contents.length && contents[0].role !== "user") contents.shift();
  const j = await gemini(CHAT_MODEL(), { systemInstruction: { parts: [{ text: SYSTEM(normLang(b.lang)) }] }, contents, generationConfig: { temperature: 0.7, maxOutputTokens: 800 } });
  const reply = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text ?? "").join("").trim();
  if (!reply) return json({ error: j.promptFeedback?.blockReason ? "এই অনুরোধের উত্তর দেওয়া যাচ্ছে না (নিরাপত্তা-ফিল্টার)।" : "AI কোনো উত্তর দেয়নি।" }, 502);
  return json({ reply, model: CHAT_MODEL() });
}

async function image(b: any): Promise<Response> {
  const prompt = clean(b.prompt, MAX_PROMPT); if (!prompt) return json({ error: "ছবির বর্ণনা (prompt) লাগবে।" }, 400);
  const style = clean(b.style, 80), bg = clean(b.background, 80), scene = clean(b.scene, 120);
  const full = `Cartoon illustration. ${style ? `Style: ${style}. ` : ""}${bg ? `Background: ${bg}. ` : ""}${scene ? `Scene/time: ${scene}. ` : ""}Subject (the description may be in Bengali, Hindi or English): ${prompt}. Clean outlines, bright friendly colours, family-friendly, no text, no watermark.`;
  const j = await gemini(IMAGE_MODEL(), { contents: [{ parts: [{ text: full }] }], generationConfig: { responseModalities: ["IMAGE"] } });
  const part = (j.candidates?.[0]?.content?.parts ?? []).find((p: any) => p?.inlineData?.data);
  if (!part) return json({ error: "ছবি তৈরি হয়নি (মডেল ছবি দেয়নি, নিরাপত্তা-ফিল্টার, বা বিনামূল্যের সীমা শেষ)।" }, 502);
  return json({ mime: part.inlineData.mimeType ?? "image/png", data: part.inlineData.data, model: IMAGE_MODEL() });
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "শুধু POST গ্রহণযোগ্য।" }, 405, { allow: "POST, OPTIONS" });
  const auth = authorize(req); if (!auth.ok) return json({ error: auth.error }, auth.status);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown", wait = limited(ip);
  if (wait) return json({ error: `অনেক অনুরোধ। ${wait} সেকেন্ড পরে চেষ্টা করুন।` }, 429, { "retry-after": String(wait) });
  if (!/application\/json/i.test(req.headers.get("content-type") ?? "")) return json({ error: "content-type: application/json লাগবে।" }, 415);
  const len = parseInt(req.headers.get("content-length") ?? "0"); if (len > MAX_BODY) return json({ error: "অনুরোধ অতি বড়।" }, 413);
  let raw = ""; try { raw = await req.text(); } catch { return json({ error: "অনুরোধ পড়া যায়নি।" }, 400); } if (raw.length > MAX_BODY) return json({ error: "অনুরোধ অতি বড়।" }, 413);
  let b: any; try { b = JSON.parse(raw); } catch { return json({ error: "ভুল JSON।" }, 400); } if (!b || typeof b !== "object" || Array.isArray(b)) return json({ error: "JSON অবজেক্ট লাগবে।" }, 400);
  try {
    if (b.type === "chat") return await chat(b);
    if (b.type === "image") return await image(b);
    return json({ error: 'type হতে হবে "chat" বা "image"।' }, 400);
  } catch (e: any) { const st = [429, 500, 504].includes(e?.status) ? e.status : 502; return json({ error: String(e?.message ?? "অজানা ত্রুটি") }, st); }
}

// Supabase-এ চালানোর সময়; টেস্টে handler আলাদাভাবে ইমপোর্ট হয়
const D = (globalThis as any).Deno; if (D?.serve && !env("JARVIS_AI_TEST")) D.serve(handler);
