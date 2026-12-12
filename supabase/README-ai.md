# J.A.R.V.I.S AI ব্যাকএন্ড (Supabase Edge Function `jarvis-ai`)

Gemini API কী শুধু Supabase Secrets-এ থাকে — অ্যাপে বা গিটহাবে কখনো নয়।

## ধাপ
1. **Gemini কী:** https://aistudio.google.com → Get API key (বিনামূল্যের স্তর আছে)।
2. **Supabase প্রজেক্ট:** https://supabase.com/dashboard → New project (ফ্রি)।
3. **Publishable/anon key নিন:** Project Settings → API Keys → `Publishable key` (`sb_publishable_…`) বা পুরোনো `anon` key। এটি অ্যাপে বসবে (এটি গোপন নয়)।
4. **ফাংশন ডিপ্লয় (দুটির একটি):**
   - **Dashboard:** Edge Functions → Deploy a new function → নাম `jarvis-ai` → `supabase/functions/jarvis-ai/index.ts`-এর পুরো কোড পেস্ট → Deploy। তারপর ফাংশনের Settings-এ **"Verify JWT"** বন্ধ করুন (নতুন publishable key JWT নয়; যাচাই ফাংশনের ভেতরেই হয়)।
   - **CLI:** `npm i -g supabase` → `supabase login` → `supabase link --project-ref <PROJECT_REF>` → `supabase functions deploy jarvis-ai --no-verify-jwt`
5. **Secrets বসান:**
   ```
   supabase secrets set GEMINI_API_KEY=<আপনার Gemini কী>
   supabase secrets set APP_ALLOWED_KEYS=<ধাপ ৩-এর publishable key>
   supabase secrets set APP_TOKEN=<একটি নিজের গোপন শব্দ>      # ঐচ্ছিক, প্রস্তাবিত
   ```
   (Dashboard → Edge Functions → Secrets থেকেও একই নামে বসানো যায়।) একাধিক key দিতে কমা ব্যবহার করুন।
6. **অ্যাপে:** J.A.R.V.I.S → ⚙ → ব্যাকএন্ড URL = `https://<PROJECT_REF>.supabase.co/functions/v1/jarvis-ai`, key = ধাপ ৩-এর key, টোকেন = APP_TOKEN (দিলে)। সংরক্ষণ।
7. **পরীক্ষা (কম্পিউটার থেকে):**
   ```
   curl -s https://<PROJECT_REF>.supabase.co/functions/v1/jarvis-ai \
     -H "Authorization: Bearer <publishable key>" -H "x-app-token: <APP_TOKEN>" -H "content-type: application/json" \
     -d '{"type":"chat","lang":"auto","messages":[{"role":"user","content":"नमस्ते, আপনি কেমন আছেন?"}]}'
   ```
   উত্তর `{"reply":"…"}` এলে ঠিক আছে।

## API
- `POST` `{ "type":"chat", "lang":"bn|hi|en|auto", "messages":[{"role":"user|assistant","content":"…"}] }` → `{ "reply": "…" }`
- `POST` `{ "type":"image", "prompt":"…", "style":"…", "background":"…", "scene":"…" }` → `{ "mime":"image/png", "data":"<base64>" }`
- ত্রুটি: `{ "error": "…বাংলা বার্তা" }` — 400 ভুল অনুরোধ, 401 অনুমতি নেই, 413 বড় অনুরোধ, 415 ভুল content-type, 429 সীমা, 502/504 AI সমস্যা, 500 সার্ভার কনফিগ।

## সীমা
- publishable key জনসমক্ষে জানা সম্ভব, তাই APP_TOKEN আর Google AI Studio-র কোটা-সীমা রাখুন। ফাংশনে প্রতি-IP হার-সীমা (ডিফল্ট ২০/মিনিট) আছে, তবে তা প্রতি ইনস্ট্যান্সের, সম্পূর্ণ নিশ্চয়তা নয়।
- বিনামূল্যের স্তরে অনুরোধ-সংখ্যা সীমিত; ছবির মডেল সব অ্যাকাউন্টে বিনামূল্যে নাও থাকতে পারে।
