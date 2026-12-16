// প্রতিটি চরিত্রের নিজস্ব কণ্ঠ: ছেলে→ছেলের, মেয়ে→মেয়ের, দাদু→দাদুর ইত্যাদি (ফোনের বাংলা কণ্ঠের সুর/ধরন বদলে)।
export type VoiceRole = "boy" | "girl" | "kid" | "man" | "woman" | "elder" | "elderF" | "deity" | "animal";
export const ROLE_PITCH: Record<VoiceRole, number> = { boy: 1.08, girl: 1.18, kid: 1.3, man: 0.92, woman: 1.08, elder: 0.8, elderF: 1.0, deity: 0.9, animal: 1.0 };
export const ROLE_VARIANT: Record<VoiceRole, number> = { boy: 0, man: 0, elder: 0, deity: 0, animal: 0, girl: 1, woman: 1, kid: 1, elderF: 1 };
export const ROLE_LABEL: Record<VoiceRole, string> = { boy: "ছেলের কণ্ঠ", girl: "মেয়ের কণ্ঠ", kid: "শিশুর কণ্ঠ", man: "পুরুষ কণ্ঠ", woman: "মহিলা কণ্ঠ", elder: "দাদুর কণ্ঠ", elderF: "ঠাকুমা/দিদার কণ্ঠ", deity: "দেবতার কণ্ঠ", animal: "সাধারণ কণ্ঠ" };
const has = (s: string, ws: string[]) => ws.some((w) => s.includes(w));
/** চরিত্রের নাম (যেমন "দাদু", "মিনি") আগে, না মিললে অ্যাসেটের আইডি/নাম দেখে ভূমিকা ঠিক করে */
export function voiceRole(assetId: string, castName = "", assetName = ""): VoiceRole {
  const n = castName.toLowerCase(), a = assetId.toLowerCase(), an = assetName;
  const byName = (s: string): VoiceRole | null => {
    if (has(s, ["ঠাকুমা", "দিদা", "ঠাম্মা", "দিদিমা", "বৃদ্ধা", "grandma", "granny"])) return "elderF";
    if (has(s, ["দাদু", "ঠাকুরদা", "বৃদ্ধ", "grandpa", "grandfather", "dadu"])) return "elder";
    if (has(s, ["শিশু", "খোকা", "খুকি", "খোকন", "বাচ্চা", "baby", "kid"])) return "kid";
    if (has(s, ["মেয়ে", "বোন", "দিদি", "girl", "meye"])) return "girl";
    if (has(s, ["ছেলে", "ভাই", "boy", "chele"])) return "boy";
    if (has(s, ["মা ", "মা-", "মহিলা", "কাকিমা", "মাসি", "পিসি", "বউ", "woman", "mother", "mom"]) || s === "মা") return "woman";
    if (has(s, ["বাবা", "কাকা", "মামা", "পুরুষ", "man", "father", "dad"])) return "man";
    return null;
  };
  const r = byName(n); if (r) return r;
  if (a === "elder" || a === "ub_dadu") return "elder"; if (a === "ub_thakuma") return "elderF";
  if (a === "kid") return "kid"; if (a === "girl" || a === "n_girl" || a === "ub_meye") return "girl";
  if (a === "boy" || a === "n_boy" || a === "ub_boy" || a === "ub_chele" || a === "p_boy") return "boy";
  if (a === "woman" || a === "singer_f" || a === "veg_seller") return "woman";
  if (["lakshmi", "durga", "saraswati", "kali", "n_durga", "n_lakshmi", "n_saraswati", "n_kali"].includes(a)) return "woman";
  if (["crow", "parrot", "pigeon", "duck", "hen", "owl", "peacock", "swan", "lion", "mouse", "bull", "garuda", "cow", "goat", "dog", "cat", "elephant", "horse", "monkey"].includes(a)) return "animal";
  if (["ganesha", "shiva", "krishna", "rama", "hanuman", "kartik", "vishnu", "n_ganesha", "n_shiva", "n_krishna", "n_rama", "n_hanuman", "n_kartik", "n_vishnu"].includes(a)) return "deity";
  const r2 = byName(an.toLowerCase()); if (r2) return r2;
  return "man";
}
export function charVoice(assetId: string, castName = "", assetName = ""): { role: VoiceRole; label: string; pitch: number; variant: number } {
  const role = voiceRole(assetId, castName, assetName); return { role, label: ROLE_LABEL[role], pitch: ROLE_PITCH[role], variant: ROLE_VARIANT[role] };
}
