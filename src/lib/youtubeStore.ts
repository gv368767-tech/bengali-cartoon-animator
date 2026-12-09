// ক্লায়েন্ট-আইডি/সিক্রেট ও টোকেন শুধু এই অ্যাপের ব্যক্তিগত ফোল্ডারে থাকে (অ্যাপের বাইরে যায় না)।
import * as FileSystem from "expo-file-system";
import type { Creds, Tokens } from "./youtube";
const P = () => (FileSystem.documentDirectory ?? "") + "yt_auth.json";
export type Saved = { creds?: Creds; tokens?: Tokens };
export async function loadSaved(): Promise<Saved> { try { return JSON.parse(await FileSystem.readAsStringAsync(P())); } catch { return {}; } }
export async function saveSaved(s: Saved) { await FileSystem.writeAsStringAsync(P(), JSON.stringify(s)); }
/** শুধু অ্যাপ থেকে সংযোগ-তথ্য সরায় (ইউটিউবের কিছু মোছে না) */
export async function forgetTokens() { const s = await loadSaved(); await saveSaved({ creds: s.creds }); }
