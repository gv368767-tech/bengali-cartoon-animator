// JARVIS Self-Development মডিউল — মূল অংশ (আলাদা ফোল্ডার, অ্যাপের বাকি কোডে নির্ভর করে না)।
// ফাইল-সিস্টেম "FsLike" দিয়ে ঢোকানো হয়, তাই Node-এ পুরো যুক্তি টেস্ট করা যায়।
// নিয়ম: কোনো ফাইল মোছা/ওভাররাইট করা শুধু স্পষ্ট consent=true পেলেই; অ্যাপের কোড/APK এই মডিউল বদলায় না।

export interface FsLike {
  exists(p: string): Promise<boolean>;
  list(dir: string): Promise<string[]>;          // নাম-তালিকা (পথ নয়)
  isDir(p: string): Promise<boolean>;
  readB64(p: string): Promise<string>;
  writeB64(p: string, b64: string): Promise<void>;
  readText(p: string): Promise<string>;
  writeText(p: string, s: string): Promise<void>;
  mkdirp(dir: string): Promise<void>;
  remove(p: string): Promise<void>;
}
export type AppInfo = { version: string; versionCode: number; packageName: string };
export const EXPECTED_PACKAGE = "com.bengalicartoon.animator";
export const PINNED_CERT_SHA1 = "5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25";
/** ব্যাকআপে যা যায় (ব্যবহারকারীর কাজ)। YouTube লগইন-তথ্য (yt_state.json) ইচ্ছা করেই বাদ। */
export const BACKUP_DIRS = ["movies", "userchars"];
const SELF = "selfdev";
/** পথ জোড়া; "file:///" জাতীয় স্কিম অক্ষত রাখে */
export const joinPath = (...p: string[]): string => { const x = p.join("/"), m = x.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/\/?/), pre = m ? m[0] : ""; return pre + x.slice(pre.length).replace(/\/{2,}/g, "/"); };
const j = joinPath;

// ---------------- SHA-256 + base64 (নিজস্ব, লাইব্রেরি ছাড়া) ----------------
const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
export function sha256(data: Uint8Array): string {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), n = data.length, tot = (((n + 9 + 63) >> 6) << 6), buf = new Uint8Array(tot); buf.set(data); buf[n] = 0x80;
  const dv = new DataView(buf.buffer); dv.setUint32(tot - 8, Math.floor((n * 8) / 4294967296)); dv.setUint32(tot - 4, (n * 8) >>> 0);
  const w = new Uint32Array(64), rr = (x: number, k: number) => (x >>> k) | (x << (32 - k));
  for (let o = 0; o < tot; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const s0 = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0; }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) { const S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25), ch = (e & f) ^ (~e & g), t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0, S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22), mj = (a & b) ^ (a & c) ^ (b & c), t2 = (S0 + mj) >>> 0; hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0; }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return Array.from(h, (x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function b64decode(s: string): Uint8Array {
  const c = s.replace(/[^A-Za-z0-9+/]/g, ""), lut: Record<string, number> = {}; for (let i = 0; i < 64; i++) lut[B64[i]] = i;
  const res: number[] = [];
  for (let i = 0; i < c.length; i += 4) { const n = (lut[c[i]] << 18) | (lut[c[i + 1]] << 12) | ((lut[c[i + 2]] ?? 0) << 6) | (lut[c[i + 3]] ?? 0); res.push((n >> 16) & 255); if (i + 2 < c.length) res.push((n >> 8) & 255); if (i + 3 < c.length) res.push(n & 255); }
  return Uint8Array.from(res);
}
export const sha256OfB64 = (b64: string) => sha256(b64decode(b64));

// ---------------- ইতিহাস (append-only লগ) ----------------
export type HistKind = "health" | "backup" | "restore" | "change" | "update" | "crash" | "verify";
export type HistEntry = { id: string; time: number; kind: HistKind; status: "ok" | "warn" | "fail" | "info"; title: string; detail: string };
const histPath = (root: string) => j(root, SELF, "history.json");
async function readJson<T>(fs: FsLike, p: string, dflt: T): Promise<T> { try { if (!(await fs.exists(p))) return dflt; return JSON.parse(await fs.readText(p)) as T; } catch { return dflt; } }
export async function addHistory(fs: FsLike, root: string, e: Omit<HistEntry, "id" | "time"> & { time?: number }): Promise<HistEntry> {
  await fs.mkdirp(j(root, SELF)); const all = await readJson<HistEntry[]>(fs, histPath(root), []), time = e.time ?? Date.now();
  const ent: HistEntry = { id: "h" + time.toString(36) + all.length.toString(36), time, kind: e.kind, status: e.status, title: e.title, detail: e.detail.slice(0, 2000) };
  all.push(ent); await fs.writeText(histPath(root), JSON.stringify(all.slice(-500))); return ent;
}
export const getHistory = async (fs: FsLike, root: string) => (await readJson<HistEntry[]>(fs, histPath(root), [])).slice().reverse();

// ---------------- ক্র্যাশ-লগ ----------------
export type Crash = { time: number; message: string; stack: string; version: string };
export async function recordCrash(fs: FsLike, root: string, err: unknown, version: string, time = Date.now()): Promise<void> {
  try { const p = j(root, SELF, "crashes.json"); await fs.mkdirp(j(root, SELF)); const all = await readJson<Crash[]>(fs, p, []);
    const e = err as { message?: string; stack?: string }; all.push({ time, message: String(e?.message ?? err).slice(0, 500), stack: String(e?.stack ?? "").slice(0, 1500), version }); await fs.writeText(p, JSON.stringify(all.slice(-50)));
  } catch { /* লগ ব্যর্থ হলে অ্যাপ থামবে না */ }
}
export const getCrashes = async (fs: FsLike, root: string) => (await readJson<Crash[]>(fs, j(root, SELF, "crashes.json"), [])).slice().reverse();

// ---------------- স্বাস্থ্য-পরীক্ষা (বাগ/সমস্যা শনাক্ত) ----------------
export type HealthItem = { id: string; label: string; status: "ok" | "warn" | "fail"; detail: string };
export type HealthReport = { time: number; items: HealthItem[]; ok: number; warn: number; fail: number; app: AppInfo };
export async function runHealth(fs: FsLike, root: string, app: AppInfo, time = Date.now()): Promise<HealthReport> {
  const items: HealthItem[] = [], add = (id: string, label: string, status: HealthItem["status"], detail: string) => items.push({ id, label, status, detail });
  add("pkg", "প্যাকেজ নাম", app.packageName === EXPECTED_PACKAGE ? "ok" : "fail", app.packageName === EXPECTED_PACKAGE ? app.packageName : `আশা: ${EXPECTED_PACKAGE}, পাওয়া: ${app.packageName}`);
  add("ver", "সংস্করণ", app.versionCode > 0 ? "ok" : "fail", `${app.version} (versionCode ${app.versionCode})`);
  // প্রজেক্ট-ফাইল
  const mdir = j(root, "movies");
  if (!(await fs.exists(mdir))) add("movies", "প্রজেক্ট ফোল্ডার", "ok", "এখনও কোনো প্রজেক্ট সেভ হয়নি");
  else {
    const files = await fs.list(mdir), metas = files.filter((f) => f.endsWith(".meta.json")), mains = files.filter((f) => f.endsWith(".json") && !f.endsWith(".meta.json"));
    let bad: string[] = [], orphanMeta: string[] = [], noMeta: string[] = [];
    for (const f of mains) { try { const m = JSON.parse(await fs.readText(j(mdir, f))); if (m.kind !== "movie" || !Array.isArray(m.scenes) || !m.scenes.length) bad.push(f); } catch { bad.push(f); } if (!files.includes(f.replace(/\.json$/, ".meta.json"))) noMeta.push(f); }
    for (const f of metas) if (!files.includes(f.replace(/\.meta\.json$/, ".json"))) orphanMeta.push(f);
    add("movies", "প্রজেক্ট-ফাইল", bad.length ? "fail" : "ok", bad.length ? `${bad.length}টি নষ্ট ফাইল: ${bad.slice(0, 3).join(", ")}` : `${mains.length}টি প্রজেক্ট ঠিক আছে`);
    if (orphanMeta.length || noMeta.length) add("meta", "প্রজেক্টের সূচি-ফাইল", "warn", `${orphanMeta.length}টি মূল-ফাইলহীন সূচি, ${noMeta.length}টি সূচিহীন প্রজেক্ট`);
  }
  // নিজের ছবির চরিত্র
  const udir = j(root, "userchars");
  if (await fs.exists(udir)) { const jf = (await fs.list(udir)).filter((f) => f.endsWith(".json")); let bad = 0; for (const f of jf) { try { JSON.parse(await fs.readText(j(udir, f))); } catch { bad++; } } add("userchars", "নিজের ছবির চরিত্র", bad ? "fail" : "ok", bad ? `${bad}টি নষ্ট বিবরণ-ফাইল` : `${jf.length}টি চরিত্র-বিবরণ ঠিক আছে`); }
  // ব্যাকআপ আছে কি
  const bl = await listBackups(fs, root); add("backup", "ব্যাকআপ", bl.length ? "ok" : "warn", bl.length ? `${bl.length}টি ব্যাকআপ, সর্বশেষ ${new Date(bl[0].time).toISOString().slice(0, 16).replace("T", " ")}` : "এখনও কোনো ব্যাকআপ নেই। আপডেটের আগে একটি নিন");
  // ক্র্যাশ
  const cr = await getCrashes(fs, root), recent = cr.filter((c) => time - c.time < 7 * 86400000);
  add("crash", "সাম্প্রতিক ক্র্যাশ (৭ দিন)", recent.length ? "warn" : "ok", recent.length ? `${recent.length}টি। সর্বশেষ: ${recent[0].message.slice(0, 120)}` : "নেই");
  const r: HealthReport = { time, items, ok: items.filter((i) => i.status === "ok").length, warn: items.filter((i) => i.status === "warn").length, fail: items.filter((i) => i.status === "fail").length, app };
  await addHistory(fs, root, { kind: "health", status: r.fail ? "fail" : r.warn ? "warn" : "ok", title: "স্বাস্থ্য-পরীক্ষা", detail: items.filter((i) => i.status !== "ok").map((i) => `${i.label}: ${i.detail}`).join("; ") || "সব ঠিক", time });
  return r;
}

// ---------------- ব্যাকআপ / পুনরুদ্ধার / রোলব্যাক ----------------
export type BackupFile = { path: string; size: number; sha256: string };
export type Manifest = { id: string; time: number; kind: "manual" | "pre-restore" | "pre-update"; app: AppInfo; files: BackupFile[] };
const bdir = (root: string) => j(root, SELF, "backups");
async function walk(fs: FsLike, root: string, rel: string, out: string[]) { const full = j(root, rel); for (const n of await fs.list(full)) { const r = rel + "/" + n; if (await fs.isDir(j(root, r))) await walk(fs, root, r, out); else out.push(r); } }
export async function createBackup(fs: FsLike, root: string, app: AppInfo, kind: Manifest["kind"] = "manual", time = Date.now()): Promise<Manifest> {
  const id = "b" + time.toString(36) + Math.floor(Math.random() * 1e4).toString(36), dir = j(bdir(root), id), files: BackupFile[] = [], rels: string[] = [];
  for (const d of BACKUP_DIRS) if (await fs.exists(j(root, d))) await walk(fs, root, d, rels);
  await fs.mkdirp(j(dir, "files"));
  for (const r of rels) { const b64 = await fs.readB64(j(root, r)), bytes = b64decode(b64); const dst = j(dir, "files", r); await fs.mkdirp(dst.slice(0, dst.lastIndexOf("/"))); await fs.writeB64(dst, b64); files.push({ path: r, size: bytes.length, sha256: sha256(bytes) }); }
  const man: Manifest = { id, time, kind, app, files }; await fs.writeText(j(dir, "manifest.json"), JSON.stringify(man));
  const v = await verifyBackup(fs, root, id); if (!v.ok) { throw new Error("ব্যাকআপ যাচাই ব্যর্থ: " + v.problems.join("; ")); }
  await addHistory(fs, root, { kind: "backup", status: "ok", title: kind === "manual" ? "ব্যাকআপ নেওয়া হয়েছে" : `স্বয়ংক্রিয় ব্যাকআপ (${kind})`, detail: `${id}: ${files.length}টি ফাইল, ${files.reduce((a, f) => a + f.size, 0)} বাইট`, time });
  return man;
}
export async function listBackups(fs: FsLike, root: string): Promise<Manifest[]> {
  const d = bdir(root); if (!(await fs.exists(d))) return []; const out: Manifest[] = [];
  for (const n of await fs.list(d)) { const m = await readJson<Manifest | null>(fs, j(d, n, "manifest.json"), null); if (m && m.id) out.push(m); }
  return out.sort((a, b) => b.time - a.time);
}
export async function verifyBackup(fs: FsLike, root: string, id: string): Promise<{ ok: boolean; problems: string[]; files: number }> {
  const dir = j(bdir(root), id), man = await readJson<Manifest | null>(fs, j(dir, "manifest.json"), null), problems: string[] = [];
  if (!man) return { ok: false, problems: ["manifest নেই বা নষ্ট"], files: 0 };
  for (const f of man.files) { const p = j(dir, "files", f.path); if (!(await fs.exists(p))) { problems.push("নেই: " + f.path); continue; } const bytes = b64decode(await fs.readB64(p)); if (bytes.length !== f.size || sha256(bytes) !== f.sha256) problems.push("হ্যাশ মেলেনি: " + f.path); }
  return { ok: problems.length === 0, problems, files: man.files.length };
}
export type RestoreResult = { ok: boolean; restored: number; rolledBack: boolean; safetyBackup: string; problems: string[] };
/** পুনরুদ্ধার: consent === true না হলে কিছুই করে না। আগে ব্যাকআপ যাচাই, তারপর বর্তমান অবস্থার নিরাপত্তা-ব্যাকআপ, তারপর ফাইল লেখা, তারপর যাচাই; ব্যর্থ হলে নিরাপত্তা-ব্যাকআপ থেকে ফেরত। ব্যাকআপে নেই এমন ফাইল মোছা হয় না। */
export async function restoreBackup(fs: FsLike, root: string, app: AppInfo, id: string, consent: boolean, time = Date.now()): Promise<RestoreResult> {
  if (consent !== true) throw new Error("ব্যবহারকারীর অনুমতি ছাড়া পুনরুদ্ধার করা যায় না");
  const dir = j(bdir(root), id), v = await verifyBackup(fs, root, id); if (!v.ok) return { ok: false, restored: 0, rolledBack: false, safetyBackup: "", problems: ["ব্যাকআপ নষ্ট, পুনরুদ্ধার বাতিল: " + v.problems.join("; ")] };
  const man = JSON.parse(await fs.readText(j(dir, "manifest.json"))) as Manifest, safety = await createBackup(fs, root, app, "pre-restore", time), problems: string[] = []; let n = 0;
  try {
    for (const f of man.files) { const dst = j(root, f.path); await fs.mkdirp(dst.slice(0, dst.lastIndexOf("/"))); await fs.writeB64(dst, await fs.readB64(j(dir, "files", f.path))); n++; }
    for (const f of man.files) { const bytes = b64decode(await fs.readB64(j(root, f.path))); if (sha256(bytes) !== f.sha256) problems.push("লেখার পর হ্যাশ মেলেনি: " + f.path); }
  } catch (e: any) { problems.push("লেখা ব্যর্থ: " + String(e?.message ?? e)); }
  if (problems.length) {
    try { const sm = JSON.parse(await fs.readText(j(bdir(root), safety.id, "manifest.json"))) as Manifest; for (const f of sm.files) { const dst = j(root, f.path); await fs.mkdirp(dst.slice(0, dst.lastIndexOf("/"))); await fs.writeB64(dst, await fs.readB64(j(bdir(root), safety.id, "files", f.path))); } } catch (e: any) { problems.push("রোলব্যাকও ব্যর্থ: " + String(e?.message ?? e)); }
    await addHistory(fs, root, { kind: "restore", status: "fail", title: "পুনরুদ্ধার ব্যর্থ, রোলব্যাক", detail: `${id}: ${problems.join("; ")}`, time });
    return { ok: false, restored: n, rolledBack: true, safetyBackup: safety.id, problems };
  }
  await addHistory(fs, root, { kind: "restore", status: "ok", title: "পুনরুদ্ধার সফল", detail: `${id} থেকে ${n}টি ফাইল। আগের অবস্থার ব্যাকআপ: ${safety.id}`, time });
  return { ok: true, restored: n, rolledBack: false, safetyBackup: safety.id, problems: [] };
}
export async function deleteBackup(fs: FsLike, root: string, id: string, consent: boolean): Promise<void> {
  if (consent !== true) throw new Error("ব্যবহারকারীর অনুমতি ছাড়া ব্যাকআপ মোছা যায় না");
  const dir = j(bdir(root), id); if (!id.startsWith("b") || id.includes("/") || id.includes("..")) throw new Error("অবৈধ ব্যাকআপ-আইডি"); await fs.remove(dir);
  await addHistory(fs, root, { kind: "backup", status: "info", title: "ব্যাকআপ মোছা হয়েছে", detail: id });
}

// ---------------- পরিবর্তনের অনুরোধ (পরিকল্পনা → অনুমোদন → ইস্যু-ফাইল) ----------------
export type ChangeStatus = "proposed" | "approved" | "rejected" | "built" | "released";
export type Change = { id: string; time: number; title: string; description: string; area: string[]; risks: string[]; tests: string[]; status: ChangeStatus; note: string };
const AREAS: [string, string[], string[]][] = [
  ["গল্প-মেকার", ["গল্প", "story", "সংলাপ", "dialogue"], ["tests/story.test.ts"]], ["ভয়েস/লিপ-সিঙ্ক", ["ভয়েস", "voice", "কণ্ঠ", "লিপ", "lip", "tts", "বাংলা কথা"], ["tests/story.test.ts", "tests/jarvis.test.ts"]],
  ["রিগিং/অ্যানিমেশন", ["রিগ", "rig", "হাত", "পা", "হাঁটা", "walk", "অ্যানিমেশন", "animation"], ["tests/autorig.test.ts"]], ["৩D", ["3d", "৩d", "মেশ", "mesh", "glb"], ["tests/mesh3d.test.ts"]],
  ["ইউটিউব", ["ইউটিউব", "youtube", "আপলোড", "upload"], ["tests/youtube.test.ts"]], ["JARVIS", ["জার্ভিস", "jarvis", "কমান্ড"], ["tests/jarvis.test.ts"]], ["ভিডিও এক্সপোর্ট", ["এক্সপোর্ট", "export", "mp4"], ["tests/scene.test.ts"]], ["হাতে-আঁকা ভিডিও", ["আঁকা", "draw", "স্কেচ"], ["tests/draw.test.ts"]],
];
export function planChange(title: string, description: string, time = Date.now()): Change {
  const t = (title + " " + description).toLowerCase(), area: string[] = [], tests = new Set<string>(["npm test (সব পুরোনো টেস্ট)"]);
  for (const [name, kws, tf] of AREAS) if (kws.some((k) => t.includes(k.toLowerCase()))) { area.push(name); tf.forEach((x) => tests.add(x)); }
  const risks = ["পুরোনো ফিচার/ডিজাইন/ডেটা ভাঙতে পারে — তাই আগে ব্যাকআপ, শেষে সব পুরোনো টেস্ট পাস লাগবে", "নতুন অনুমতি লাগলে CI-র অনুমতি-গেট আলাদাভাবে পরীক্ষা করতে হবে"];
  if (/অনুমতি|permission|ইন্টারনেট|network|মাইক|camera|ক্যামেরা/i.test(t)) risks.push("অনুমতি/নেটওয়ার্ক বদলাবে — ব্যবহারকারীর স্পষ্ট সম্মতি লাগবে");
  if (/মুছ|ডিলিট|delete|শেয়ার|share/i.test(t)) risks.push("মোছা/শেয়ার — প্রতিবার ব্যবহারকারীর অনুমতি লাগবে");
  return { id: "c" + time.toString(36), time, title: title.trim().slice(0, 120), description: description.trim().slice(0, 4000), area: area.length ? area : ["অনির্ধারিত (হাতে ঠিক করুন)"], risks, tests: [...tests], status: "proposed", note: "" };
}
const chPath = (root: string) => j(root, SELF, "changes.json");
export const listChanges = async (fs: FsLike, root: string) => (await readJson<Change[]>(fs, chPath(root), [])).slice().reverse();
export async function saveChange(fs: FsLike, root: string, c: Change): Promise<void> { await fs.mkdirp(j(root, SELF)); const all = await readJson<Change[]>(fs, chPath(root), []); const i = all.findIndex((x) => x.id === c.id); if (i >= 0) all[i] = c; else all.push(c); await fs.writeText(chPath(root), JSON.stringify(all)); await addHistory(fs, root, { kind: "change", status: "info", title: `পরিবর্তনের অনুরোধ: ${c.title}`, detail: `${c.id} → ${c.status}` }); }
const ALLOWED: Record<ChangeStatus, ChangeStatus[]> = { proposed: ["approved", "rejected"], approved: ["built", "rejected"], rejected: [], built: ["released"], released: [] };
/** অবস্থা বদল: proposed→approved শুধু ব্যবহারকারীর স্পষ্ট অনুমোদনে (approvedByUser=true); JARVIS নিজে অনুমোদন করতে পারে না */
export function transition(c: Change, to: ChangeStatus, approvedByUser: boolean): Change {
  if (!ALLOWED[c.status].includes(to)) throw new Error(`${c.status} থেকে ${to}-এ যাওয়া যায় না`);
  if (c.status === "proposed" && to === "approved" && approvedByUser !== true) throw new Error("ব্যবহারকারীর অনুমোদন ছাড়া অনুমোদিত হয় না");
  return { ...c, status: to };
}
export const toIssueMarkdown = (c: Change) => `## ${c.title}\n\n**অবস্থা:** ${c.status} · **আইডি:** ${c.id}\n\n### বিবরণ\n${c.description}\n\n### প্রভাবিত অংশ\n${c.area.map((a) => "- " + a).join("\n")}\n\n### ঝুঁকি\n${c.risks.map((a) => "- " + a).join("\n")}\n\n### পরীক্ষার তালিকা\n${c.tests.map((a) => "- [ ] " + a).join("\n")}\n\n_নিয়ম: মূল অ্যাপের কোড বদলের আগে ব্যাকআপ, কোড-রিভিউ, ইউনিট ও ইন্টিগ্রেশন টেস্ট এবং ব্যবহারকারীর অনুমোদন লাগবে। বিল্ড/টেস্ট GitHub CI-তে হয়; অ্যাপ নিজে নিজের সোর্স বদলায় না।_\n`;

// ---------------- আপডেট-পরীক্ষা (GitHub রিলিজ থেকে) ----------------
export type Release = { tag: string; build: number; url: string; versionName: string | null; versionCode: number | null; certSha1: string | null; sha256: string | null; notes: string };
export function parseReleases(json: any[]): Release[] {
  const out: Release[] = [];
  for (const r of Array.isArray(json) ? json : []) {
    const tag = String(r?.tag_name ?? ""); if (!/^apk-\d+$/.test(tag) || r?.draft || r?.prerelease) continue;
    const a = (r.assets ?? []).find((x: any) => /\.apk$/i.test(String(x?.name ?? "")) && /^https:\/\/github\.com\//.test(String(x?.browser_download_url ?? ""))); if (!a) continue;
    const notes = String(r.body ?? ""), g = (re: RegExp) => notes.match(re)?.[1] ?? null;
    out.push({ tag, build: Number(tag.slice(4)), url: a.browser_download_url, versionName: g(/version:\s*([0-9.]+)/i), versionCode: g(/versionCode:\s*(\d+)/i) ? Number(g(/versionCode:\s*(\d+)/i)) : null, certSha1: g(/SHA-1[^:]*:\s*([0-9A-F:]{59})/i)?.toUpperCase() ?? null, sha256: g(/SHA-256:\s*([0-9a-f]{64})/i), notes: notes.slice(0, 600) });
  }
  return out.sort((a, b) => b.build - a.build);
}
export type UpdateCheck = { latest: Release | null; previous: Release | null; state: "newer" | "same" | "older" | "unknown" | "none"; certOk: boolean | null; message: string };
export function checkUpdate(rels: Release[], app: AppInfo): UpdateCheck {
  const latest = rels[0] ?? null; if (!latest) return { latest: null, previous: null, state: "none", certOk: null, message: "কোনো APK রিলিজ পাওয়া যায়নি" };
  const certOk = latest.certSha1 ? latest.certSha1 === PINNED_CERT_SHA1 : null;
  const prev = rels.find((r) => r.versionCode != null && r.versionCode < app.versionCode) ?? null; // রোলব্যাক-লক্ষ্য: বর্তমানের আগের জানা সংস্করণ; অনুমান নয়
  if (latest.versionCode == null) return { latest, previous: prev, state: "unknown", certOk, message: `সর্বশেষ ${latest.tag}-এর রিলিজ-নোটে versionCode নেই, তাই নতুন কি না নিশ্চিত বলা যায় না` };
  const state = latest.versionCode > app.versionCode ? "newer" : latest.versionCode === app.versionCode ? "same" : "older";
  return { latest, previous: prev, state, certOk, message: state === "newer" ? `নতুন সংস্করণ ${latest.versionName ?? "?"} (${latest.tag}) আছে` : state === "same" ? "আপনি সর্বশেষ সংস্করণেই আছেন" : "রিলিজের চেয়ে আপনার সংস্করণ নতুন" };
}
