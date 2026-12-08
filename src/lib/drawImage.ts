// আঁকার জন্য ছবি লোড: গ্যালারির PNG/JPG/JPEG → (১) রেখা-নির্ণয়ের ছোট পিক্সেল, (২) চূড়ান্ত রঙিন ছবির কপি (≤১৬০০ পিক্সেল)
import * as FileSystem from "expo-file-system";
import { AlphaType, ColorType, ImageFormat, Skia } from "@shopify/react-native-skia";
import { getUserCharDir, setUserCharDir, userCharKey, userCharPath } from "../art/userPaths";

export type DrawImage = { id: string; key: string; w: number; h: number; rgba: Uint8Array; rw: number; rh: number };

export async function loadDrawImage(uri: string): Promise<DrawImage> {
  if (!getUserCharDir()) setUserCharDir((FileSystem.documentDirectory ?? "") + "userchars/");
  const dir = getUserCharDir(), di = await FileSystem.getInfoAsync(dir); if (!di.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const data = await Skia.Data.fromURI(uri), img = Skia.Image.MakeImageFromEncoded(data);
  if (!img) throw new Error("ছবিটি পড়া যায়নি। PNG, JPG বা JPEG ছবি দিন।");
  const draw = (maxSide: number) => {
    const k = Math.min(1, maxSide / Math.max(img.width(), img.height())), w = Math.max(2, Math.round(img.width() * k)), h = Math.max(2, Math.round(img.height() * k));
    const s = Skia.Surface.MakeOffscreen(w, h); if (!s) throw new Error("ছবি প্রসেস করা যায়নি (মেমরি কম)");
    const cv = s.getCanvas(); cv.scale(k, k); cv.drawImage(img, 0, 0); s.flush(); return { snap: s.makeImageSnapshot(), w, h };
  };
  const big = draw(1600), small = draw(520);
  const px = small.snap.readPixels(0, 0, { width: small.w, height: small.h, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul }) as Uint8Array | null;
  if (!px) throw new Error("ছবির পিক্সেল পড়া যায়নি।");
  const id = "draw_" + Date.now().toString(36);
  await FileSystem.writeAsStringAsync(userCharPath(id), big.snap.encodeToBase64(ImageFormat.PNG, 100), { encoding: FileSystem.EncodingType.Base64 });
  return { id, key: userCharKey(id), w: big.w, h: big.h, rgba: new Uint8Array(px), rw: small.w, rh: small.h };
}
export async function cleanDrawImage(id: string) { try { await FileSystem.deleteAsync(userCharPath(id), { idempotent: true }); } catch { /* */ } }
