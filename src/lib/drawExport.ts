// হ্যান্ড-ড্রয়িং ভিডিও MP4 এক্সপোর্ট: ফ্রেমগুলো JS-এ হিসাব, আঁকা + এনকোড নেটিভ মডিউলে (বিদ্যমান পাইপলাইন)
import * as FileSystem from "expo-file-system";
import StudioExport from "../../modules/studio-export";
import { DrawSettings, Plan, STAGE_H, STAGE_W, bakedBackdrop, doneAt, frameShapes, paintRunsAt } from "./handDraw";
import { userCharPath } from "../art/userPaths";
import type { Quality } from "./exporter";

const FPS = 24, round = (_k: string, v: unknown) => (typeof v === "number" ? Math.round(v * 10) / 10 : v);
export type DrawMusic = { uri: string; vol: number } | null;

export async function exportDrawing(p: Plan, st: DrawSettings, img: { id: string; key: string; w: number; h: number }, q: Quality, music: DrawMusic, onProgress: (f: number, msg: string) => void, isCancelled: () => boolean): Promise<string> {
  if (!StudioExport) throw new Error("এক্সপোর্ট শুধু ইনস্টল করা APK-তে কাজ করে (Expo Go-তে নয়)");
  const w = q === 1080 ? 1920 : 1280, h = q === 1080 ? 1080 : 720, frames = Math.max(1, Math.round(st.seconds * FPS));
  const out = ((FileSystem.cacheDirectory ?? "") + `draw_${Date.now()}.mp4`).replace("file://", "");
  onProgress(0.02, "শুরু হচ্ছে…");
  await StudioExport.begin(JSON.stringify({ out, w, h, fps: FPS, totalMs: Math.round(st.seconds * 1000), bitrate: q === 1080 ? 8_000_000 : 4_000_000, music: music ? music.uri.replace("file://", "") : "", musicVol: music?.vol ?? 0.5, voices: [], clips: [] }));
  try {
    await StudioExport.setAtlases(JSON.stringify({ [img.key]: userCharPath(img.id).replace("file://", "") }));
    let baked = -1, bakedRuns = 0; const BATCH = 6, io = { imgKey: img.key, imgW: img.w, imgH: img.h };
    for (let i = 0; i < frames; i += BATCH) {
      if (isCancelled()) { await StudioExport.cancel(); throw new Error("বাতিল করা হয়েছে"); }
      const first = doneAt(p, i / FPS), runs = paintRunsAt(p, i / FPS);
      if (baked < 0 || first - baked > 30 || runs - bakedRuns > 150) { // সম্পূর্ণ রেখা ও রঙ-ভরা অংশ কাগজের সঙ্গে একবারে এঁকে রাখা (প্রতি ফ্রেমে আবার পাঠাতে হয় না)
        baked = first; bakedRuns = runs; await StudioExport.setBackground("dr", JSON.stringify(bakedBackdrop(p, st, io, first, runs), round));
      }
      const batch: unknown[] = [];
      for (let k = i; k < Math.min(frames, i + BATCH); k++) batch.push({ bg: "dr", caption: "", items: [{ x: 0, y: 0, sx: 1, sy: 1, rot: 0, shadow: false, shapes: frameShapes(p, k / FPS, { st, ...io, baked, bakedRuns }) }] });
      await StudioExport.drawFrames(JSON.stringify(batch, round));
      onProgress(0.05 + 0.9 * Math.min(1, (i + BATCH) / frames), `ফ্রেম ${Math.min(frames, i + BATCH)}/${frames}`);
    }
    onProgress(0.97, "MP4 ফাইল চূড়ান্ত হচ্ছে…");
    const path = await StudioExport.finish(); onProgress(1, "সম্পন্ন"); return path;
  } catch (e) { try { await StudioExport.cancel(); } catch { /* */ } throw e; }
}
void STAGE_W; void STAGE_H;
