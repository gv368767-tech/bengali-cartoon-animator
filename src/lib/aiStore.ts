// AI সেটিং/ইতিহাস/ছবি ফোনের ব্যক্তিগত ফোল্ডারে। (ব্যাকআপে যায় না: শুধু movies/userchars যায়)
import * as FileSystem from "expo-file-system";
import { AiConfig, ChatMsg, DEFAULT_AI, cleanConfig, trimHistory } from "./aiClient";
const D = () => FileSystem.documentDirectory ?? "";
const CFG = () => D() + "ai_config.json", HIST = () => D() + "ai_chat.json", IMG = () => D() + "ai_images/";
const rd = async (p: string) => { try { const i = await FileSystem.getInfoAsync(p); return i.exists ? await FileSystem.readAsStringAsync(p) : null; } catch { return null; } };
export async function loadAiConfig(): Promise<AiConfig | null> { const t = await rd(CFG()); let c = cleanConfig({}); if (t) { try { c = cleanConfig(JSON.parse(t)); } catch { /* */ } } return { url: c.url || DEFAULT_AI.url, anon: c.anon || DEFAULT_AI.anon, token: c.token }; } // সংরক্ষিত মান আগে; না থাকলে ডিফল্ট URL ও publishable key
export async function saveAiConfig(c: AiConfig) { await FileSystem.writeAsStringAsync(CFG(), JSON.stringify(cleanConfig(c))); }
export async function loadChat(): Promise<ChatMsg[]> { const t = await rd(HIST()); if (!t) return []; try { const a = JSON.parse(t); return Array.isArray(a) ? a.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string") : []; } catch { return []; } }
export async function saveChat(h: ChatMsg[]) { try { await FileSystem.writeAsStringAsync(HIST(), JSON.stringify(trimHistory(h))); } catch { /* */ } }
export async function clearChat() { try { await FileSystem.deleteAsync(HIST(), { idempotent: true }); } catch { /* */ } }
export async function saveImage(b64: string, mime: string): Promise<string> {
  await FileSystem.makeDirectoryAsync(IMG(), { intermediates: true }).catch(() => {});
  const ext = mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : "png", uri = IMG() + "cartoon_" + Date.now() + "." + ext;
  await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 }); return uri;
}
