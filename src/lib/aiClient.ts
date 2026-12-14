// AI ব্যাকএন্ডের ক্লায়েন্ট। অ্যাপে শুধু ব্যাকএন্ড URL + anon (public) কী থাকে; LLM-এর গোপন কী কখনো নয়।
export type AiConfig = { url: string; anon: string; token: string };
export type ChatMsg = { role: "user" | "assistant"; content: string };
export type Fetcher = (url: string, init: any) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export const isConfigured = (c: AiConfig | null): c is AiConfig => !!c && /^https:\/\/[^\s]+$/.test(c.url.trim());
/** ডিফল্ট ব্যাকএন্ড (আপনার Supabase প্রজেক্ট "bengali-cartoon-jarvis")। URL ও publishable key প্রকাশ্য — গোপন নয়। গোপন টোকেন ও Gemini কী কখনও কোডে নয়: টোকেন ⚙ সেটিং-এ বসে, Gemini কী শুধু Supabase Secrets-এ। */
export const DEFAULT_AI: AiConfig = { url: "https://whthtbpgdwreifgbnnsa.supabase.co/functions/v1/jarvis-ai", anon: "sb_publishable_C8vapdyQ_zML0QFFGMpeqA_bJdKqyjW", token: "" };
export const cleanConfig = (c: Partial<AiConfig>): AiConfig => ({ url: (c.url ?? "").trim().replace(/\/+$/, ""), anon: (c.anon ?? "").trim(), token: (c.token ?? "").trim() });

async function call(cfg: AiConfig, body: unknown, f: Fetcher, timeoutMs: number): Promise<any> {
  if (!isConfigured(cfg)) throw new Error("AI ব্যাকএন্ড সেট করা নেই। ⚙ AI সেটিং-এ ব্যাকএন্ড URL দিন।");
  // হেডারে শুধু ASCII চলে; বাংলা/অদৃশ্য অক্ষর থাকলে ফোন নেটওয়ার্ক-ত্রুটি দেখায়, তাই আগেই পরিষ্কার বার্তা।
  if (/[^\x21-\x7e]/.test(cfg.anon)) throw new Error("anon/publishable কী-তে ভুল অক্ষর (ফাঁকা বা বাংলা) আছে। আবার বসান।");
  if (/[^\x21-\x7e]/.test(cfg.token)) throw new Error("APP_TOKEN-এ ভুল অক্ষর আছে। শুধু ইংরেজি অক্ষর, সংখ্যা ও চিহ্ন চলে, ফাঁকা বা বাংলা নয়।");
  const headers: Record<string, string> = { "content-type": "application/json" }; if (cfg.anon) { headers.authorization = "Bearer " + cfg.anon; headers.apikey = cfg.anon; } if (cfg.token) headers["x-app-token"] = cfg.token;
  let r; try { r = await Promise.race([f(cfg.url, { method: "POST", headers, body: JSON.stringify(body) }), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("TIMEOUT")), timeoutMs))]); }
  catch (e: any) { throw new Error(e?.message === "TIMEOUT" ? "AI সাড়া দিতে দেরি করছে। ইন্টারনেট দেখে আবার চেষ্টা করুন।" : "ইন্টারনেট বা ব্যাকএন্ডে পৌঁছানো যায়নি। (" + String(e?.message ?? e).slice(0, 80) + ")"); }
  const txt = await r.text(); let j: any = null; try { j = JSON.parse(txt); } catch { /* */ }
  if (!r.ok) throw new Error(r.status === 401 ? "ব্যাকএন্ড অনুমতি দেয়নি (anon key বা টোকেন ভুল)।" : r.status === 404 ? "ব্যাকএন্ড URL ভুল বা ফাংশন ডিপ্লয় হয়নি।" : r.status === 429 ? "AI-এর বিনামূল্যের সীমা শেষ। কিছুক্ষণ পরে চেষ্টা করুন।" : (j?.error ?? `ব্যাকএন্ড ত্রুটি (${r.status})`));
  if (!j) throw new Error("ব্যাকএন্ডের উত্তর পড়া যায়নি।"); return j;
}
export async function askAI(cfg: AiConfig, history: ChatMsg[], lang: "bn" | "en", f: Fetcher): Promise<string> {
  const j = await call(cfg, { type: "chat", lang, messages: history.slice(-30) }, f, 45000); if (typeof j.reply !== "string" || !j.reply.trim()) throw new Error("AI কোনো উত্তর দেয়নি।"); return j.reply.trim();
}
export async function genImage(cfg: AiConfig, o: { prompt: string; style: string; background: string; scene: string }, f: Fetcher): Promise<{ mime: string; data: string }> {
  if (!o.prompt.trim()) throw new Error("ছবির বর্ণনা লিখুন।");
  const j = await call(cfg, { type: "image", ...o }, f, 90000); if (typeof j.data !== "string" || j.data.length < 100) throw new Error("ছবি পাওয়া যায়নি।"); return { mime: j.mime || "image/png", data: j.data };
}
/** ইতিহাস ছোট রাখা: সর্বশেষ n বার্তা */
export const trimHistory = (h: ChatMsg[], n = 40) => h.slice(-n);
