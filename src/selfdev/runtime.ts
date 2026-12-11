// অ্যাপের ভেতরে চলার অংশ: ফাইল-সিস্টেম অ্যাডাপ্টার, অ্যাপের তথ্য, ক্র্যাশ-লগ হুক।
import * as FileSystem from "expo-file-system";
import type { AppInfo, FsLike } from "./core";
import { recordCrash } from "./core";

const appJson = require("../../app.json").expo as { version: string; android: { versionCode: number; package: string } };
export const APP_INFO: AppInfo = { version: appJson.version, versionCode: appJson.android.versionCode, packageName: appJson.android.package };
export const ROOT = FileSystem.documentDirectory ?? "";
const B64 = { encoding: FileSystem.EncodingType.Base64 };
export const expoFs: FsLike = {
  exists: async (p) => (await FileSystem.getInfoAsync(p)).exists,
  list: (d) => FileSystem.readDirectoryAsync(d),
  isDir: async (p) => { const i = await FileSystem.getInfoAsync(p); return i.exists && i.isDirectory === true; },
  readB64: (p) => FileSystem.readAsStringAsync(p, B64), writeB64: (p, b) => FileSystem.writeAsStringAsync(p, b, B64),
  readText: (p) => FileSystem.readAsStringAsync(p), writeText: (p, s) => FileSystem.writeAsStringAsync(p, s),
  mkdirp: (d) => FileSystem.makeDirectoryAsync(d, { intermediates: true }), remove: (p) => FileSystem.deleteAsync(p, { idempotent: true }),
};
/** ক্র্যাশ লগে রাখা (কখনো নিজে ক্র্যাশ করে না) */
export function logCrash(e: unknown) { try { void recordCrash(expoFs, ROOT, e, APP_INFO.version); } catch { /* নীরব */ } }
