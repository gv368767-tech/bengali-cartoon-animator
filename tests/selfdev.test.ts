// JARVIS Self-Dev মডিউল: SHA-256, স্বাস্থ্য-পরীক্ষা, ব্যাকআপ/যাচাই/পুনরুদ্ধার/রোলব্যাক, সম্মতি-গেট, পরিবর্তন-অনুরোধ, আপডেট-পরীক্ষা।
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as nfs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { joinPath, AppInfo, FsLike, PINNED_CERT_SHA1, addHistory, b64decode, checkUpdate, createBackup, deleteBackup, getCrashes, getHistory, listBackups, listChanges, parseReleases, planChange, recordCrash, restoreBackup, runHealth, saveChange, sha256, toIssueMarkdown, transition, verifyBackup } from "../src/selfdev/core";

const mkFs = (failWrite?: (p: string, n: number) => boolean): FsLike => { let writes = 0; return {
  exists: async (p) => nfs.existsSync(p), list: async (d) => nfs.readdirSync(d), isDir: async (p) => nfs.statSync(p).isDirectory(),
  readB64: async (p) => nfs.readFileSync(p).toString("base64"), writeB64: async (p, b) => { writes++; if (failWrite?.(p, writes)) throw new Error("ডিস্ক-ত্রুটি (পরীক্ষামূলক)"); nfs.writeFileSync(p, Buffer.from(b, "base64")); },
  readText: async (p) => nfs.readFileSync(p, "utf8"), writeText: async (p, s) => nfs.writeFileSync(p, s), mkdirp: async (d) => { nfs.mkdirSync(d, { recursive: true }); }, remove: async (p) => nfs.rmSync(p, { recursive: true, force: true }),
}; };
const APP: AppInfo = { version: "2.17.0", versionCode: 37, packageName: "com.bengalicartoon.animator" };
const tmp = () => nfs.mkdtempSync(path.join(os.tmpdir(), "sd-"));
const movie = (id: string) => JSON.stringify({ kind: "movie", id, name: id, scenes: [{ n: 1 }], updatedAt: 1 });
function seed(root: string) {
  nfs.mkdirSync(root + "/movies", { recursive: true }); nfs.mkdirSync(root + "/userchars/sub", { recursive: true });
  nfs.writeFileSync(root + "/movies/a.json", movie("a")); nfs.writeFileSync(root + "/movies/a.meta.json", JSON.stringify({ id: "a", name: "a", scenes: 1, updatedAt: 1 }));
  nfs.writeFileSync(root + "/userchars/c1.json", JSON.stringify({ k: 1 })); nfs.writeFileSync(root + "/userchars/sub/p.png", Buffer.from([137, 80, 78, 71, 0, 255, 1, 2, 3]));
  nfs.writeFileSync(root + "/yt_state.json", JSON.stringify({ token: "SECRET-TOKEN" }));
}

(async () => {
  // ১) SHA-256 ও base64 — Node-এর crypto-র সঙ্গে মিলিয়ে
  for (const len of [0, 1, 3, 55, 56, 63, 64, 65, 1000, 70001]) { const b = Buffer.alloc(len); for (let i = 0; i < len; i++) b[i] = (i * 31 + 7) & 255; assert.equal(sha256(b), createHash("sha256").update(b).digest("hex"), "sha256 len " + len); assert.deepEqual(Buffer.from(b64decode(b.toString("base64"))), b, "b64 len " + len); }
  assert.equal(sha256(new TextEncoder().encode("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

  assert.equal(joinPath("file:///data/user/0/app/files/", "selfdev", "x.json"), "file:///data/user/0/app/files/selfdev/x.json"); assert.equal(joinPath("/tmp/a/", "/b"), "/tmp/a/b");
  // ২) স্বাস্থ্য-পরীক্ষা: সুস্থ → ঠিক; নষ্ট প্রজেক্ট ও ভুল প্যাকেজ → fail
  const fs = mkFs(), root = tmp(); seed(root);
  let h = await runHealth(fs, root, APP); assert.equal(h.fail, 0); assert.ok(h.items.find((i) => i.id === "backup")!.status === "warn", "ব্যাকআপ না থাকলে সতর্কতা");
  nfs.writeFileSync(root + "/movies/bad.json", "{ not json"); h = await runHealth(fs, root, APP); assert.ok(h.items.find((i) => i.id === "movies")!.status === "fail", "নষ্ট প্রজেক্ট ধরতে হবে");
  nfs.rmSync(root + "/movies/bad.json"); assert.equal((await runHealth(fs, root, { ...APP, packageName: "x.y" })).items.find((i) => i.id === "pkg")!.status, "fail");
  // ক্র্যাশ-লগ
  await recordCrash(fs, root, new Error("পরীক্ষামূলক ক্র্যাশ"), APP.version); assert.equal((await getCrashes(fs, root))[0].message, "পরীক্ষামূলক ক্র্যাশ"); assert.equal((await runHealth(fs, root, APP)).items.find((i) => i.id === "crash")!.status, "warn");

  // ৩) ব্যাকআপ: ফাইল-তালিকা, yt_state বাদ, যাচাই, ছেঁড়া ধরা
  const b = await createBackup(fs, root, APP); assert.equal(b.files.length, 4); assert.ok(!b.files.some((f) => f.path.includes("yt_state")), "লগইন-তথ্য ব্যাকআপে যাবে না");
  assert.ok((await verifyBackup(fs, root, b.id)).ok); assert.equal((await listBackups(fs, root)).length, 1);
  const bp = root + "/selfdev/backups/" + b.id + "/files/userchars/c1.json"; nfs.writeFileSync(bp, "tampered"); assert.equal((await verifyBackup(fs, root, b.id)).ok, false, "নষ্ট ব্যাকআপ ধরতে হবে"); nfs.writeFileSync(bp, JSON.stringify({ k: 1 })); assert.ok((await verifyBackup(fs, root, b.id)).ok);

  // ৪) পুনরুদ্ধার: অনুমতি ছাড়া নয়; অনুমতিতে ফেরে; অতিরিক্ত ফাইল মোছে না
  nfs.writeFileSync(root + "/movies/a.json", movie("changed")); nfs.writeFileSync(root + "/movies/extra.json", movie("extra"));
  await assert.rejects(restoreBackup(fs, root, APP, b.id, false as any), /অনুমতি/); assert.ok(nfs.readFileSync(root + "/movies/a.json", "utf8").includes("changed"), "অনুমতি ছাড়া কিছু বদলায়নি");
  const r = await restoreBackup(fs, root, APP, b.id, true); assert.ok(r.ok && !r.rolledBack); assert.equal(nfs.readFileSync(root + "/movies/a.json", "utf8"), movie("a")); assert.ok(nfs.existsSync(root + "/movies/extra.json"), "অতিরিক্ত ফাইল মোছা হয়নি");
  assert.ok(nfs.existsSync(root + "/selfdev/backups/" + r.safetyBackup + "/manifest.json"), "নিরাপত্তা-ব্যাকআপ আছে");
  // ৫) পুনরুদ্ধার ব্যর্থ → রোলব্যাক: আবার বদলে, এবার ডিস্ক-ত্রুটি ঢুকিয়ে
  nfs.writeFileSync(root + "/movies/a.json", movie("before-fail")); const marker = movie("before-fail");
  const fsF = mkFs((p) => p.endsWith("/movies/a.meta.json") && !p.includes("/backups/")); const rf = await restoreBackup(fsF, root, APP, b.id, true);
  assert.equal(rf.ok, false); assert.ok(rf.rolledBack, "ব্যর্থ হলে রোলব্যাক"); assert.equal(nfs.readFileSync(root + "/movies/a.json", "utf8"), marker, "রোলব্যাকে আগের অবস্থা ফিরেছে");
  // নষ্ট ব্যাকআপ থেকে পুনরুদ্ধার বাতিল
  nfs.writeFileSync(bp, "tampered"); const rb = await restoreBackup(fs, root, APP, b.id, true); assert.equal(rb.ok, false); assert.equal(rb.safetyBackup, "");
  // ৬) ব্যাকআপ মোছা: অনুমতি ও আইডি-যাচাই
  await assert.rejects(deleteBackup(fs, root, b.id, false as any), /অনুমতি/); await assert.rejects(deleteBackup(fs, root, "../movies", true), /অবৈধ/); await deleteBackup(fs, root, b.id, true); assert.ok(!nfs.existsSync(root + "/selfdev/backups/" + b.id)); assert.ok(nfs.existsSync(root + "/movies/a.json"), "মূল ডেটা অক্ষত");

  // ৭) পরিবর্তনের অনুরোধ: পরিকল্পনা, অনুমোদন-গেট, ইস্যু-মার্কডাউন
  const c = planChange("ইউটিউব আপলোডে থাম্বনেইল", "ইউটিউব ম্যানেজারে থাম্বনেইল আপলোড ঠিক করো এবং ইন্টারনেট অনুমতি দেখো", 1000);
  assert.ok(c.area.includes("ইউটিউব") && c.tests.includes("tests/youtube.test.ts") && c.risks.some((x) => x.includes("সম্মতি"))); assert.equal(c.status, "proposed");
  assert.throws(() => transition(c, "approved", false), /অনুমোদন/); assert.throws(() => transition(c, "built", true), /যাওয়া যায় না/);
  const ap = transition(c, "approved", true); assert.equal(ap.status, "approved"); assert.equal(transition(ap, "built", false).status, "built"); assert.throws(() => transition(transition(c, "rejected", true), "approved", true));
  await saveChange(fs, root, c); await saveChange(fs, root, ap); const ls = await listChanges(fs, root); assert.equal(ls.length, 1); assert.equal(ls[0].status, "approved"); assert.ok(toIssueMarkdown(ap).includes("- [ ] tests/youtube.test.ts"));

  // ৮) ইতিহাস
  await addHistory(fs, root, { kind: "update", status: "info", title: "t", detail: "d" }); const hist = await getHistory(fs, root); assert.ok(hist.length >= 8); assert.ok(hist.some((x) => x.kind === "restore" && x.status === "fail"), "ব্যর্থ পুনরুদ্ধার ইতিহাসে আছে"); assert.ok(hist.some((x) => x.kind === "backup"));

  // ৯) আপডেট-পরীক্ষা: নতুন/একই/অজানা, শুধু https://github.com APK, cert-পিন
  const rel = (n: number, body: string, url = `https://github.com/o/r/releases/download/apk-${n}/a.apk`, extra: object = {}) => ({ tag_name: "apk-" + n, body, assets: [{ name: "BengaliCartoonAnimator.apk", browser_download_url: url }], ...extra });
  const notes = (vc: number, vn: string, cert = PINNED_CERT_SHA1) => `Bengali Cartoon Animator Android APK. version: ${vn}\nversionCode: ${vc}\nSigning certificate SHA-1: ${cert}\nSHA-256: ${"a".repeat(64)}`;
  const rels = parseReleases([rel(44, notes(38, "2.17.1")), rel(43, notes(37, "2.17.0")), rel(42, "old, no info"), { tag_name: "win-19", assets: [] }, rel(45, notes(39, "9"), "https://evil.example/x.apk"), rel(46, notes(40, "9"), undefined, { draft: true })]);
  assert.deepEqual(rels.map((x) => x.tag), ["apk-44", "apk-43", "apk-42"], "win/অবৈধ-URL/draft বাদ"); const u = checkUpdate(rels, APP); assert.equal(u.state, "newer"); assert.equal(u.certOk, true); assert.equal(u.previous, null, "আগের সংস্করণ জানা না থাকলে অনুমান নয়"); const withOld = checkUpdate(parseReleases([rel(44, notes(38, "2.17.1")), rel(43, notes(37, "2.17.0")), rel(41, notes(36, "2.16.2"))]), APP); assert.equal(withOld.previous!.tag, "apk-41");
  assert.equal(checkUpdate(rels.slice(1), APP).state, "same"); assert.equal(checkUpdate(rels.slice(2), APP).state, "unknown"); assert.equal(checkUpdate([], APP).state, "none");
  assert.equal(checkUpdate(parseReleases([rel(50, notes(41, "3", "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD"))]), APP).certOk, false, "ভিন্ন সই-চিহ্ন ধরতে হবে");
  console.log("✅ Self-Dev মডিউল টেস্ট পাস (SHA-256, স্বাস্থ্য, ব্যাকআপ, সম্মতি-গেট, রোলব্যাক, পরিবর্তন-অনুরোধ, আপডেট-পরীক্ষা)");
})();
