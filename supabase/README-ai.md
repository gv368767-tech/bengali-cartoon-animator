# J.A.R.V.I.S AI ব্যাকএন্ড সেটআপ (API-কী অ্যাপে বা গিটহাবে থাকে না)

1. **Gemini API কী (বিনামূল্যের স্তর আছে):** https://aistudio.google.com → "Get API key"।
2. **Supabase প্রজেক্ট** (ফ্রি) খুলুন। Edge Function ডিপ্লয়: `supabase functions deploy jarvis-ai` (বা Dashboard → Edge Functions → New → `supabase/functions/jarvis-ai/index.ts` পেস্ট)।
3. **Secrets** (Dashboard → Edge Functions → Secrets): `GEMINI_API_KEY` = আপনার কী। ঐচ্ছিক: `APP_TOKEN` (একটি গোপন শব্দ), `GEMINI_CHAT_MODEL`, `GEMINI_IMAGE_MODEL`।
4. অ্যাপে J.A.R.V.I.S → ⚙ AI সেটিং: **ব্যাকএন্ড URL** = `https://<প্রজেক্ট-আইডি>.supabase.co/functions/v1/jarvis-ai`, **anon key** = Supabase → Settings → API → `anon` (public) কী। APP_TOKEN দিলে সেটাও বসান।
5. anon কী ও APP_TOKEN অ্যাপে থাকলেও Gemini কী কখনো অ্যাপে যায় না। অপব্যবহার ঠেকাতে Google AI Studio-তে কোটা সীমিত রাখুন।

সীমা: বিনামূল্যের স্তরে অনুরোধ-সংখ্যা সীমিত; ছবি-মডেল সব অঞ্চলে/অ্যাকাউন্টে বিনামূল্যে নাও থাকতে পারে (তখন অ্যাপে স্পষ্ট ত্রুটি আসবে)। ভিডিও-জেনারেশন এখনও যোগ হয়নি।
