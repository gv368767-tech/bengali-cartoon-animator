// অ্যাটলাস ছবি একবার লোড করে মনে রাখে (অফলাইন, অ্যাপের ভেতরের ফাইল থেকে)
import { Skia, SkImage } from "@shopify/react-native-skia";
import { Image } from "react-native";
import { ATLAS } from "./sprites/images";
import { videoBgPath } from "./videoBg";
import { USR_PREFIX, userCharPath } from "./userPaths";

const cache = new Map<string, SkImage>(), pending = new Set<string>(), subs = new Set<() => void>();
export const onSpriteLoaded = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function atlasImage(k: string): SkImage | null {
  const hit = cache.get(k); if (hit) return hit;
  const usr = k.startsWith(USR_PREFIX), dyn = k.startsWith("vid:") || usr;
  if (!pending.has(k) && (dyn || ATLAS[k] != null)) {
    pending.add(k);
    const uri = usr ? userCharPath(k.slice(USR_PREFIX.length)) : dyn ? videoBgPath(k.slice(4)) : Image.resolveAssetSource(ATLAS[k]).uri;
    Skia.Data.fromURI(uri).then((d) => { const im = Skia.Image.MakeImageFromEncoded(d); if (im) cache.set(k, im); subs.forEach((f) => f()); }).catch(() => { pending.delete(k); });
  }
  return null;
}

/** মেমরিতে তৈরি ছবি (যেমন রিগ-পরীক্ষার অংশ-অ্যাটলাস) নামে বসানো */
export function putAtlasImage(k: string, im: SkImage) { cache.set(k, im); subs.forEach((f) => f()); }
