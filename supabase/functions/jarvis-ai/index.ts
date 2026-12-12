// J.A.R.V.I.S AI ব্যাকএন্ড (Supabase Edge Function, Deno)। API-কী শুধু এখানকার "Secrets"-এ থাকে — অ্যাপে বা গিটহাবে কখনো নয়।
// সেটআপ: supabase/README-ai.md দেখুন।
const CHAT_MODEL = Deno.env.get("GEMINI_CHAT_MODEL") ?? "gemini-2.5-flash";
const IMAGE_MODEL = Deno.env.get("GEMINI_IMAGE_MODEL") ?? "gemini-2.5-flash-image";
const KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const APP_TOKEN = Deno.env.get("APP_TOKEN") ?? ""; // ঐচ্ছিক: সেট করলে অ্যাপকে একই টোকেন পাঠাতে হবে
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8" } });

const SYSTEM = (lang: string) => `You are J.A.R.V.I.S, a friendly, intelligent assistant inside the "Bengali Cartoon Studio" Android app. ` +
  (lang === "en" ? "Reply in clear English." : "Reply in natural, simple Bengali (বাংলা) unless the user writes in English. Keep answers short and speakable, because they are read aloud.") +
  " Be honest: if you are unsure, say so. Never claim to have performed phone actions yourself; the app does those separately.";

async function gemini(model: string, body: unknown) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": KEY }, body: JSON.stringify(body) });
  const txt = await r.text(); let j: any = {}; try { j = JSON.parse(txt); } catch { /* */ }
  if (!r.ok) throw Object.assign(new Error(j?.error?.message ?? `AI সেবা ত্রুটি (${r.status})`), { status: r.status });
  return j;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST লাগবে" }, 405);
  if (!KEY) return json({ error: "ব্যাকএন্ডে GEMINI_API_KEY সেট করা নেই।" }, 500);
  if (APP_TOKEN && req.headers.get("x-app-token") !== APP_TOKEN) return json({ error: "অনুমতি নেই।" }, 401);
  let b: any; try { b = await req.json(); } catch { return json({ error: "ভুল অনুরোধ।" }, 400); }
  try {
    if (b.type === "chat") {
      const msgs = Array.isArray(b.messages) ? b.messages.slice(-30) : []; if (!msgs.length) return json({ error: "বার্তা নেই।" }, 400);
      const contents = msgs.map((m: any) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content ?? "").slice(0, 4000) }] }));
      const j = await gemini(CHAT_MODEL, { systemInstruction: { parts: [{ text: SYSTEM(b.lang === "en" ? "en" : "bn") }] }, contents, generationConfig: { temperature: 0.7, maxOutputTokens: 700 } });
      const reply = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("").trim();
      return reply ? json({ reply }) : json({ error: "AI কোনো উত্তর দেয়নি (নিরাপত্তা-ফিল্টার বা ফাঁকা ফল)।" }, 502);
    }
    if (b.type === "image") {
      const prompt = String(b.prompt ?? "").slice(0, 800).trim(); if (!prompt) return json({ error: "বর্ণনা লিখুন।" }, 400);
      const style = String(b.style ?? "").slice(0, 80), bg = String(b.background ?? "").slice(0, 80), scene = String(b.scene ?? "").slice(0, 120);
      const full = `Cartoon illustration. ${style ? "Style: " + style + ". " : ""}${bg ? "Background: " + bg + ". " : ""}${scene ? "Scene: " + scene + ". " : ""}Subject: ${prompt}. Clean outlines, bright friendly colours, no text or watermark.`;
      const j = await gemini(IMAGE_MODEL, { contents: [{ parts: [{ text: full }] }], generationConfig: { responseModalities: ["IMAGE"] } });
      const part = (j.candidates?.[0]?.content?.parts ?? []).find((p: any) => p.inlineData?.data);
      return part ? json({ mime: part.inlineData.mimeType ?? "image/png", data: part.inlineData.data }) : json({ error: "ছবি তৈরি হয়নি (মডেল ছবি দেয়নি, বা বিনামূল্যের সীমা শেষ)।" }, 502);
    }
    return json({ error: "অজানা type" }, 400);
  } catch (e: any) { return json({ error: String(e?.message ?? e) }, e?.status === 429 ? 429 : 502); }
});
