// YouTube চ্যানেল ম্যানেজার — লজিক। OAuth 2.0 "device flow" (লিমিটেড-ইনপুট ক্লায়েন্ট), শুধু নিজের চ্যানেলের জন্য।
// নিরাপত্তা: আপলোডের ফাংশন consent=true ছাড়া চলে না। কোনো ভিডিও/মন্তব্য/চ্যানেলের তথ্য মোছা বা বদলানোর ফাংশন নেই।
// স্কোপ: device-flow-তে শুধু youtube / youtube.readonly চলে (Google-এর ডক)। তাই Analytics API (watch time) এখানে নেই।
export type Creds = { clientId: string; clientSecret: string };
export type Tokens = { access: string; refresh?: string; expiresAt: number };
export type FetchFn = (url: string, init?: any) => Promise<{ ok: boolean; status: number; headers: { get(k: string): string | null }; json(): Promise<any>; text(): Promise<string> }>;
export const SCOPE = "https://www.googleapis.com/auth/youtube";
const DEVICE_URL = "https://oauth2.googleapis.com/device/code", TOKEN_URL = "https://oauth2.googleapis.com/token", API = "https://www.googleapis.com/youtube/v3";

const form = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&");
const FORM = { "Content-Type": "application/x-www-form-urlencoded" };

export async function startDeviceAuth(c: Creds, f: FetchFn) {
  const r = await f(DEVICE_URL, { method: "POST", headers: FORM, body: form({ client_id: c.clientId, scope: SCOPE }) });
  const j = await r.json();
  if (!r.ok || !j.device_code) throw new Error(authErr(j));
  return { deviceCode: j.device_code as string, userCode: j.user_code as string, url: (j.verification_url ?? "https://www.google.com/device") as string, interval: Math.max(3, Number(j.interval ?? 5)), expiresIn: Number(j.expires_in ?? 1800) };
}
/** এক দফা পোলিং: tokens | "pending" | "slow" — ভুল হলে throw */
export async function pollDeviceToken(c: Creds, deviceCode: string, f: FetchFn, now = Date.now()): Promise<Tokens | "pending" | "slow"> {
  const r = await f(TOKEN_URL, { method: "POST", headers: FORM, body: form({ client_id: c.clientId, client_secret: c.clientSecret, device_code: deviceCode, grant_type: "urn:ietf:params:oauth:grant-type:device_code" }) });
  const j = await r.json();
  if (j.access_token) return { access: j.access_token, refresh: j.refresh_token, expiresAt: now + (Number(j.expires_in ?? 3600) - 60) * 1000 };
  if (j.error === "authorization_pending") return "pending";
  if (j.error === "slow_down") return "slow";
  throw new Error(authErr(j));
}
export async function refreshAccess(c: Creds, t: Tokens, f: FetchFn, now = Date.now()): Promise<Tokens> {
  if (!t.refresh) throw new Error("আবার সংযোগ করতে হবে (রিফ্রেশ টোকেন নেই)।");
  const r = await f(TOKEN_URL, { method: "POST", headers: FORM, body: form({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: t.refresh, grant_type: "refresh_token" }) });
  const j = await r.json();
  if (!j.access_token) throw new Error(j.error === "invalid_grant" ? "সংযোগের মেয়াদ শেষ। আবার সংযোগ করুন। (Google-এর টেস্টিং মোডে ৭ দিন পর মেয়াদ শেষ হয়।)" : authErr(j));
  return { access: j.access_token, refresh: t.refresh, expiresAt: now + (Number(j.expires_in ?? 3600) - 60) * 1000 };
}
function authErr(j: any): string {
  const e = String(j?.error ?? "");
  const m: Record<string, string> = {
    invalid_client: "Client ID/Secret ভুল, অথবা ক্লায়েন্টের ধরন \"TVs and Limited Input devices\" নয়।",
    access_denied: "আপনি অনুমতি দেননি, বা এই Google অ্যাকাউন্ট টেস্ট-ইউজার তালিকায় নেই।",
    invalid_grant: "কোডের মেয়াদ শেষ বা আগেই ব্যবহার হয়েছে। আবার চেষ্টা করুন।",
    org_internal: "প্রজেক্টটি শুধু একটি সংস্থার অ্যাকাউন্টের জন্য সীমিত।",
    admin_policy_enforced: "Google Workspace অ্যাডমিন এই অনুমতি আটকে রেখেছেন।",
    invalid_scope: "এই স্কোপ ব্যবহার করা যায়নি।",
  };
  return m[e] ?? (j?.error_description ? String(j.error_description) : "অনুমোদন ব্যর্থ: " + (e || "অজানা ত্রুটি"));
}

/** ভ্যালিড টোকেন (দরকার হলে রিফ্রেশ করে) */
export async function freshTokens(c: Creds, t: Tokens, f: FetchFn, now = Date.now()): Promise<Tokens> { return t.expiresAt > now ? t : refreshAccess(c, t, f, now); }

async function api(token: string, path: string, f: FetchFn) {
  const r = await f(API + path, { headers: { Authorization: "Bearer " + token } });
  const j = await r.json();
  if (!r.ok) throw new Error(apiErr(j, r.status));
  return j;
}
export function apiErr(j: any, status: number): string {
  const reason = j?.error?.errors?.[0]?.reason ?? j?.error?.status ?? "";
  const m: Record<string, string> = {
    quotaExceeded: "YouTube API-র দৈনিক কোটা শেষ। কাল আবার চেষ্টা করুন।", dailyLimitExceeded: "YouTube API-র দৈনিক সীমা শেষ।", uploadLimitExceeded: "আজকের আপলোড-সীমা শেষ।",
    forbidden: "এই কাজের অনুমতি নেই।", commentsDisabled: "এই ভিডিওতে মন্তব্য বন্ধ।", youtubeSignupRequired: "এই Google অ্যাকাউন্টে YouTube চ্যানেল নেই।",
    insufficientPermissions: "অনুমতি অপর্যাপ্ত। আবার সংযোগ করুন।", UNAUTHENTICATED: "সংযোগের মেয়াদ শেষ। আবার সংযোগ করুন।",
    mediaBodyRequired: "ভিডিও ফাইল খালি।", invalidTitle: "টাইটেল গ্রহণযোগ্য নয় (< > থাকলে বা ১০০ অক্ষরের বেশি হলে এটা হয়)।", invalidDescription: "বিবরণ গ্রহণযোগ্য নয়।", invalidTags: "ট্যাগ গ্রহণযোগ্য নয়।",
    forbiddenCustomThumbnail: "কাস্টম থাম্বনেইল দিতে চ্যানেল ভেরিফাই করা লাগে।",
  };
  return (m[reason] ?? j?.error?.message ?? "YouTube ত্রুটি " + status) + (m[reason] ? "" : ` (${status})`);
}

export type ChannelInfo = { id: string; title: string; subs: number | null; views: number; videos: number; uploadsPlaylist: string };
export async function getChannel(token: string, f: FetchFn): Promise<ChannelInfo> {
  const j = await api(token, "/channels?part=snippet,statistics,contentDetails&mine=true", f);
  const c = j.items?.[0]; if (!c) throw new Error("এই অ্যাকাউন্টে কোনো YouTube চ্যানেল পাওয়া যায়নি।");
  return { id: c.id, title: c.snippet?.title ?? "", subs: c.statistics?.hiddenSubscriberCount ? null : Number(c.statistics?.subscriberCount ?? 0), views: Number(c.statistics?.viewCount ?? 0), videos: Number(c.statistics?.videoCount ?? 0), uploadsPlaylist: c.contentDetails?.relatedPlaylists?.uploads ?? "" };
}
export type VideoStat = { id: string; title: string; publishedAt: string; views: number; likes: number; comments: number; privacy?: string };
export async function listVideos(token: string, playlist: string, f: FetchFn, max = 15): Promise<VideoStat[]> {
  if (!playlist) return [];
  const p = await api(token, `/playlistItems?part=contentDetails&maxResults=${max}&playlistId=${encodeURIComponent(playlist)}`, f);
  const ids: string[] = (p.items ?? []).map((i: any) => i.contentDetails?.videoId).filter(Boolean); if (!ids.length) return [];
  const v = await api(token, `/videos?part=snippet,statistics,status&id=${ids.join(",")}`, f);
  return (v.items ?? []).map((i: any) => ({ id: i.id, title: i.snippet?.title ?? "", publishedAt: i.snippet?.publishedAt ?? "", views: Number(i.statistics?.viewCount ?? 0), likes: Number(i.statistics?.likeCount ?? 0), comments: Number(i.statistics?.commentCount ?? 0), privacy: i.status?.privacyStatus }));
}
export type Comment = { id: string; author: string; text: string; videoId: string; likes: number };
export async function listComments(token: string, channelId: string, f: FetchFn, max = 30): Promise<Comment[]> {
  const j = await api(token, `/commentThreads?part=snippet&allThreadsRelatedToChannelId=${encodeURIComponent(channelId)}&maxResults=${max}&order=time&textFormat=plainText`, f);
  return (j.items ?? []).map((i: any) => { const s = i.snippet?.topLevelComment?.snippet ?? {}; return { id: i.id, author: s.authorDisplayName ?? "", text: s.textDisplay ?? "", videoId: i.snippet?.videoId ?? s.videoId ?? "", likes: Number(s.likeCount ?? 0) }; });
}

// ---------------- আপলোড ----------------
export type Meta = { title: string; description: string; tags: string[]; privacy: "private" | "unlisted" | "public"; publishAt?: string; shorts?: boolean; madeForKids?: boolean };
export function validateMeta(m: Meta, now = Date.now()): string[] {
  const e: string[] = [];
  if (!m.title.trim()) e.push("টাইটেল দিন।"); if (m.title.length > 100) e.push("টাইটেল ১০০ অক্ষরের বেশি।"); if (/[<>]/.test(m.title)) e.push("টাইটেলে < বা > চলবে না।");
  if (new TextEncoder().encode(m.description).length > 5000) e.push("বিবরণ ৫০০০ বাইটের বেশি।"); if (/[<>]/.test(m.description)) e.push("বিবরণে < বা > চলবে না।");
  if (m.tags.join(",").length > 500) e.push("ট্যাগ মোট ৫০০ অক্ষরের বেশি।");
  if (m.publishAt) { const t = Date.parse(m.publishAt); if (isNaN(t)) e.push("শিডিউলের তারিখ ঠিক নয়।"); else if (t < now + 15 * 60 * 1000) e.push("শিডিউল কমপক্ষে ১৫ মিনিট পরের হতে হবে।"); if (m.privacy !== "private") e.push("শিডিউল করতে প্রাইভেসি \"private\" থাকতে হবে (সময়ে নিজে public হবে)।"); }
  return e;
}
/** API-র JSON বডি। Shorts হলে #Shorts যোগ হয় */
export function buildUploadBody(m: Meta) {
  let title = m.title.trim(), description = m.description;
  if (m.shorts) { if (!/#shorts/i.test(title + description)) description = (description.trim() + "\n\n#Shorts").trim(); }
  const status: any = { privacyStatus: m.privacy, selfDeclaredMadeForKids: !!m.madeForKids };
  if (m.publishAt) status.publishAt = new Date(m.publishAt).toISOString();
  return { snippet: { title, description, tags: m.tags, categoryId: "1" /* Film & Animation */ }, status };
}
/** রিজিউমেবল সেশন শুরু। consent=true ছাড়া throw। ফেরত: আপলোড URL */
export async function createUploadSession(token: string, m: Meta, size: number, mime: string, consent: boolean, f: FetchFn): Promise<string> {
  if (consent !== true) throw new Error("ব্যবহারকারীর অনুমতি ছাড়া আপলোড করা যায় না।");
  const errs = validateMeta(m); if (errs.length) throw new Error(errs.join(" "));
  if (!size) throw new Error("ভিডিও ফাইল খালি।");
  const r = await f("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(size), "X-Upload-Content-Type": mime }, body: JSON.stringify(buildUploadBody(m)) });
  if (!r.ok) { let j: any = {}; try { j = await r.json(); } catch { /* */ } throw new Error(apiErr(j, r.status)); }
  const loc = r.headers.get("location"); if (!loc) throw new Error("আপলোড-সেশনের ঠিকানা পাওয়া যায়নি।");
  return loc;
}
export const thumbUrl = (videoId: string) => `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`;

// ---------------- লেখা/আইডিয়া/বিশ্লেষণ (অফলাইন টেমপ্লেট — AI নয়) ----------------
const pick = <T,>(a: T[], seed: number) => a[Math.abs(seed) % a.length];
const hash = (s: string) => { let h = 7; for (const ch of s) h = (h * 31 + ch.codePointAt(0)!) | 0; return h; };
export function makeTitles(topic: string): string[] {
  const t = topic.trim() || "নতুন কার্টুন"; const ts = ["দেখুন: {t} | বাংলা কার্টুন", "{t} — মজার বাংলা কার্টুন গল্প", "{t} 😲 শেষে চমক! | Bengali Cartoon", "ছোটদের জন্য {t} | বাংলা কার্টুন", "{t} | নতুন বাংলা অ্যানিমেশন"];
  return ts.map((x) => x.replace("{t}", t)).filter((x) => x.length <= 100);
}
export function makeDescription(topic: string, channel = ""): string {
  const t = topic.trim() || "এই কার্টুন";
  return `${t} — বাংলা কার্টুন গল্প।\n\nভিডিও ভালো লাগলে লাইক দিন, শেয়ার করুন এবং ${channel ? channel + " " : ""}চ্যানেল সাবস্ক্রাইব করুন।\nআপনার মতামত কমেন্টে জানান।\n\n#বাংলাকার্টুন #BengaliCartoon #${t.replace(/\s+/g, "")}`;
}
export function makeTags(topic: string): string[] {
  const w = topic.split(/\s+/).filter((x) => x.length > 1).slice(0, 5);
  const base = ["বাংলা কার্টুন", "Bengali cartoon", "বাংলা গল্প", "Bangla animation", "ছোটদের গল্প", "kids story bengali"];
  const out: string[] = []; let len = 0;
  for (const x of [...w, topic.trim(), ...base]) { if (x && !out.includes(x) && len + x.length + 1 <= 450) { out.push(x); len += x.length + 1; } }
  return out;
}
const IDEA_A = ["দাদু ও নাতির", "ঠাকুমার ঝুলির", "গ্রামের এক ছেলের", "দুই বন্ধুর", "এক চালাক শিয়ালের", "মেলার দিনের", "বর্ষার রাতের", "স্কুলের প্রথম দিনের", "এক ছোট্ট পাখির", "পুজোর সকালের"];
const IDEA_B = ["মজার গল্প", "শিক্ষামূলক গল্প", "রহস্যের গল্প", "দুষ্টুমির গল্প", "সাহসের গল্প", "বন্ধুত্বের গল্প"];
const IDEA_C = ["শেষে চমক রাখুন", "৩০ সেকেন্ডের শর্টস করুন", "একটি ছড়া যোগ করুন", "দর্শককে প্রশ্ন করে শেষ করুন", "পরের পর্বের ইঙ্গিত দিন"];
export function dailyIdeas(dateKey: string, n = 5): string[] { // একই দিনে একই তালিকা
  const h = hash(dateKey), out: string[] = [];
  for (let i = 0; i < n; i++) out.push(`${pick(IDEA_A, h + i * 7)} ${pick(IDEA_B, h + i * 13)} — ${pick(IDEA_C, h + i * 5)}।`);
  return out;
}
export function analyze(videos: VideoStat[]): string[] {
  if (!videos.length) return ["বিশ্লেষণের জন্য এখনও কোনো ভিডিও নেই।"];
  const out: string[] = [], by = [...videos].sort((a, b) => b.views - a.views), avg = videos.reduce((s, v) => s + v.views, 0) / videos.length;
  out.push(`সেরা ভিডিও: "${by[0].title}" — ${by[0].views} ভিউ।`);
  if (videos.length > 1) out.push(`সবচেয়ে কম: "${by[by.length - 1].title}" — ${by[by.length - 1].views} ভিউ। গড় ভিউ প্রায় ${Math.round(avg)}।`);
  const eng = (v: VideoStat) => (v.views ? (v.likes + v.comments) / v.views : 0), be = [...videos].sort((a, b) => eng(b) - eng(a))[0];
  if (be.views >= 10) out.push(`সবচেয়ে বেশি সাড়া: "${be.title}" (লাইক+কমেন্ট ÷ ভিউ ≈ ${(eng(be) * 100).toFixed(1)}%)।`);
  const rec = [...videos].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 3), old = by.slice(0, 3);
  const ra = rec.reduce((s, v) => s + v.views, 0) / rec.length, oa = old.reduce((s, v) => s + v.views, 0) / old.length;
  if (videos.length >= 6) out.push(ra >= oa * 0.8 ? "সাম্প্রতিক ভিডিওগুলো ভালো চলছে।" : "সাম্প্রতিক ভিডিওর ভিউ সেরা ভিডিওগুলোর চেয়ে বেশ কম। টাইটেল/থাম্বনেইল বদলে দেখতে পারেন।");
  out.push("দ্রষ্টব্য: Watch time এখানে দেখা যায় না (Google-এর device-flow-তে Analytics API অনুমোদিত নয়)। এটা YouTube Studio-তে দেখুন।");
  return out;
}
export function draftReply(c: Comment): string {
  const t = c.text.toLowerCase(), name = c.author.replace(/^@/, "") || "বন্ধু";
  if (/\?|কি|কী|কেন|কিভাবে|কখন|কবে|কোথায়/.test(t)) return `ধন্যবাদ ${name}! আপনার প্রশ্নটা দেখেছি। এ নিয়ে পরের ভিডিওতে আরও বলার চেষ্টা করব। ❤️`;
  if (/ভালো|সুন্দর|দারুণ|অসাধারণ|মজা|love|nice|great|awesome|good/.test(t)) return `অনেক ধন্যবাদ ${name}! আপনার ভালো লাগা আমাদের অনুপ্রেরণা। সঙ্গে থাকুন। 🙏`;
  if (/খারাপ|বাজে|ভুল|bad|worst/.test(t)) return `মতামত জানানোর জন্য ধন্যবাদ ${name}। কী ঠিক করলে ভালো হয় জানালে পরের বার চেষ্টা করব।`;
  return `ধন্যবাদ ${name}, কমেন্ট করার জন্য! ❤️`;
}
