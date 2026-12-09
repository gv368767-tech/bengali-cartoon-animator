import assert from "node:assert/strict";
import { Meta, analyze, apiErr, buildUploadBody, createUploadSession, dailyIdeas, draftReply, freshTokens, getChannel, listComments, makeTags, makeTitles, pollDeviceToken, startDeviceAuth, validateMeta } from "../src/lib/youtube";
const R = (j: any, ok = true, status = 200, headers: Record<string, string> = {}) => ({ ok, status, headers: { get: (k: string) => headers[k.toLowerCase()] ?? null }, json: async () => j, text: async () => JSON.stringify(j) });
const C = { clientId: "id", clientSecret: "sec" };
(async () => {
  // device flow
  let calls: any[] = []; const f1: any = async (u: string, i: any) => { calls.push([u, i]); return R({ device_code: "dc", user_code: "ABCD-EFGH", verification_url: "https://www.google.com/device", interval: 5, expires_in: 1800 }); };
  const d = await startDeviceAuth(C, f1); assert.equal(d.userCode, "ABCD-EFGH"); assert.ok(calls[0][1].body.includes("scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fyoutube")); assert.ok(!calls[0][1].body.includes("client_secret"));
  const seq = [R({ error: "authorization_pending" }, false, 428), R({ error: "slow_down" }, false, 403), R({ access_token: "A", refresh_token: "R", expires_in: 3600 })]; const f2: any = async () => seq.shift();
  assert.equal(await pollDeviceToken(C, "dc", f2), "pending"); assert.equal(await pollDeviceToken(C, "dc", f2), "slow"); const tk = await pollDeviceToken(C, "dc", f2, 1000) as any; assert.equal(tk.access, "A"); assert.equal(tk.refresh, "R"); assert.equal(tk.expiresAt, 1000 + 3540000);
  await assert.rejects(pollDeviceToken(C, "dc", (async () => R({ error: "access_denied" }, false, 403)) as any), /অনুমতি দেননি/);
  await assert.rejects(startDeviceAuth(C, (async () => R({ error: "invalid_client" }, false, 401)) as any), /Client ID/);
  // refresh
  const f3: any = async (_u: string, i: any) => { assert.ok(i.body.includes("grant_type=refresh_token")); return R({ access_token: "B", expires_in: 3600 }); };
  const t2 = await freshTokens(C, { access: "A", refresh: "R", expiresAt: 5 }, f3, 10); assert.equal(t2.access, "B"); assert.equal(t2.refresh, "R");
  const t3 = await freshTokens(C, { access: "A", refresh: "R", expiresAt: 99 }, (async () => { throw new Error("no"); }) as any, 10); assert.equal(t3.access, "A");
  await assert.rejects(freshTokens(C, { access: "A", refresh: "R", expiresAt: 5 }, (async () => R({ error: "invalid_grant" }, false, 400)) as any, 10), /মেয়াদ শেষ/);
  // channel / comments
  const f4: any = async (u: string, i: any) => { assert.equal(i.headers.Authorization, "Bearer T"); assert.ok(!i.method || i.method === "GET"); return R({ items: [{ id: "UC1", snippet: { title: "চ্যানেল" }, statistics: { subscriberCount: "120", viewCount: "9000", videoCount: "14" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] }); };
  const ch = await getChannel("T", f4); assert.equal(ch.subs, 120); assert.equal(ch.views, 9000); assert.equal(ch.uploadsPlaylist, "UU1");
  const hid: any = async () => R({ items: [{ id: "x", snippet: {}, statistics: { hiddenSubscriberCount: true, viewCount: "1" } }] }); assert.equal((await getChannel("T", hid)).subs, null);
  const cm: any = async () => R({ items: [{ id: "c1", snippet: { videoId: "v1", topLevelComment: { snippet: { authorDisplayName: "@রহিম", textDisplay: "খুব সুন্দর", likeCount: 2 } } } }] });
  const cs = await listComments("T", "UC1", cm); assert.equal(cs[0].videoId, "v1"); assert.equal(cs[0].likes, 2);
  // আপলোড: অনুমতি ছাড়া নয়
  const m: Meta = { title: "গল্প", description: "d", tags: ["a"], privacy: "private" };
  let hit = 0; const fu: any = async (_u: string, i: any) => { hit++; return R({}, true, 200, { location: "https://up/loc" }); };
  await assert.rejects(createUploadSession("T", m, 100, "video/mp4", false as any, fu), /অনুমতি/); await assert.rejects(createUploadSession("T", m, 100, "video/mp4", undefined as any, fu), /অনুমতি/); assert.equal(hit, 0);
  assert.equal(await createUploadSession("T", m, 100, "video/mp4", true, fu), "https://up/loc"); assert.equal(hit, 1);
  await assert.rejects(createUploadSession("T", { ...m, title: "" }, 100, "video/mp4", true, fu), /টাইটেল/); await assert.rejects(createUploadSession("T", m, 0, "video/mp4", true, fu), /খালি/); assert.equal(hit, 1);
  // শিডিউল/ভ্যালিডেশন
  const now = Date.parse("2026-12-10T00:00:00Z");
  assert.equal(validateMeta({ ...m, publishAt: "2026-12-12T10:00:00Z" }, now).length, 0);
  assert.ok(validateMeta({ ...m, publishAt: "2026-12-10T00:05:00Z" }, now).join().includes("১৫ মিনিট")); assert.ok(validateMeta({ ...m, privacy: "public", publishAt: "2026-12-12T10:00:00Z" }, now).join().includes("private"));
  assert.ok(validateMeta({ ...m, title: "a<b" }).length > 0); assert.ok(validateMeta({ ...m, title: "x".repeat(101) }).length > 0);
  const b = buildUploadBody({ ...m, publishAt: "2026-12-12T10:00:00+05:30", shorts: true }); assert.equal(b.status.publishAt, "2026-12-12T04:30:00.000Z"); assert.ok(b.snippet.description.includes("#Shorts")); assert.equal(b.status.privacyStatus, "private");
  assert.ok(!buildUploadBody({ ...m, description: "x #shorts" , shorts: true }).snippet.description.includes("#Shorts"));
  // লেখা/আইডিয়া
  assert.ok(makeTitles("চাঁদের বুড়ি").every((x) => x.length <= 100 && x.includes("চাঁদের বুড়ি"))); const tg = makeTags("চাঁদের বুড়ি গল্প"); assert.ok(tg.join(",").length <= 500 && tg.includes("বাংলা কার্টুন"));
  assert.deepEqual(dailyIdeas("2026-12-10"), dailyIdeas("2026-12-10")); assert.equal(dailyIdeas("2026-12-10", 5).length, 5); assert.notDeepEqual(dailyIdeas("2026-12-10"), dailyIdeas("2026-12-11"));
  const an = analyze([{ id: "1", title: "A", publishedAt: "2026-01-01", views: 100, likes: 10, comments: 5 }, { id: "2", title: "B", publishedAt: "2026-02-01", views: 5, likes: 0, comments: 0 }]); assert.ok(an[0].includes("A") && an.join().includes("Watch time")); assert.ok(analyze([])[0].includes("নেই"));
  assert.ok(draftReply({ id: "1", author: "@রহিম", text: "খুব সুন্দর", videoId: "v", likes: 0 }).includes("রহিম")); assert.ok(draftReply({ id: "1", author: "x", text: "এটা কবে আসবে?", videoId: "v", likes: 0 }).includes("প্রশ্ন"));
  assert.ok(apiErr({ error: { errors: [{ reason: "quotaExceeded" }] } }, 403).includes("কোটা"));
  console.log("✅ YouTube ম্যানেজার টেস্ট পাস (OAuth, আপলোড-অনুমতি, শিডিউল, ভ্যালিডেশন)");
})();
