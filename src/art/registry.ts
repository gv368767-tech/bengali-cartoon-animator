import { videoBgDef } from "./videoBg";
import { Action, Pose, Shape } from "./shapes";
import { HUMANS, humanShapes } from "./human";
import { ANIMALS, quadShapes } from "./animal";
import { BIRDS, birdShapes } from "./bird";
import * as P from "./props";
import * as V from "./vehicles";
import { PHOTO_ACTIONS, PhotoDef, photoBounds, photoShapes } from "./photoChar";
import { RIG_ACTIONS } from "./rigChar";
import { RIGS } from "./sprites/rigs";
import { ANIMS } from "./anim";
import { DEITY_LIST } from "./deity";
import { BACKGROUNDS } from "./backgrounds";
import { SPRITE_LIST, spriteShapes } from "./sprite";

export type Cat = "bg" | "nature" | "human" | "animal" | "bird" | "object" | "hindu" | "style2" | "vehicle" | "temple" | "market" | "stage" | "photo";
export type AssetDef = {
  id: string; name: string; cat: Cat;
  layer: "back" | "ground";           // back = সূর্য/মেঘ/পাহাড় (গভীরতা-স্কেল নেই)
  scale: number; defaultY: number;
  actions: Action[]; defaultAction: Exclude<Action, "auto">;
  shadow: number;                      // ছায়ার প্রস্থ (0 = নেই)
  side: boolean;                       // পাশ-মুখী (চলার দিকে ঘুরবে)
  talk: boolean;
  atlasKey?: string;                  // ছবি-চরিত্রের ফাইল-চাবি (এক্সপোর্টে ছবির পথ লাগে)
  rig?: "human" | "sprite";                       // মানুষের হাড়-রিগ (সব অ্যানিমেশন/ভিউ/লিপ-সিঙ্ক)
  bounds: [number, number, number, number];
  build: (p: Pose) => Shape[];
};

const HA: Action[] = ANIMS.map((a) => a.id);
const human = (id: string, name: string, scale: number, top: number): AssetDef => ({
  id, name, cat: "human", layer: "ground", scale, defaultY: 600, actions: HA, defaultAction: "stand", shadow: 50, side: false, talk: true, rig: "human",
  bounds: [-80, top, 80, 8], build: (p) => humanShapes(HUMANS[id], p),
});
const animal = (id: string, name: string, scale: number): AssetDef => {
  const d = ANIMALS[id];
  return { id, name, cat: "animal", layer: "ground", scale, defaultY: 600, actions: ["stand", "walk", "run", "jump", "sit"], defaultAction: "stand", shadow: d.bodyRx * 1.05, side: true, talk: true,
    bounds: [-d.bodyRx - 60, d.hy - d.hr * 1.8, d.hx + d.hr * 2, 8], build: (p) => quadShapes(d, p) };
};
const bird = (id: string, name: string, scale: number): AssetDef => {
  const d = BIRDS[id];
  return { id, name, cat: "bird", layer: "ground", scale, defaultY: 300, actions: ["fly", "stand", "walk", "run"], defaultAction: "fly", shadow: 0, side: true, talk: true,
    bounds: [-100 * d.size, -140 * d.size, 60 * d.size, 8], build: (p) => birdShapes(d, p) };
};
const deity = (id: string, name: string, scale: number): AssetDef => ({
  id, name, cat: "hindu", layer: "ground", scale, defaultY: 600, actions: HA, defaultAction: "stand", shadow: 55, side: false, talk: true, rig: "human",
  bounds: [-120, -380, 120, 8], build: (p) => humanShapes(HUMANS[id], p),
});
const vahanaQ = (id: string, name: string, scale: number): AssetDef => ({ ...animal(id, name, scale), cat: "hindu" });
const vahanaB = (id: string, name: string, scale: number, def: "fly" | "stand" = "stand"): AssetDef => ({ ...bird(id, name, scale), cat: "hindu", defaultAction: def, defaultY: def === "fly" ? 300 : 600, shadow: def === "fly" ? 0 : 60 });
const sprite = (d: (typeof SPRITE_LIST)[number]): AssetDef => ({
  id: "n_" + d.id, name: d.name, cat: "style2", layer: "ground", scale: 1, defaultY: 600, actions: d.actions, defaultAction: "stand", shadow: 55, side: false, talk: true, rig: "sprite",
  bounds: [-110, -d.ground * d.k - 10, 110, 8], build: (p) => spriteShapes(d.id, p),
});
const prop = (id: string, name: string, cat: Cat, b: [number, number, number, number], build: (p: Pose) => Shape[], o: Partial<AssetDef> = {}): AssetDef => ({
  id, name, cat, layer: "ground", scale: 1, defaultY: 600, actions: ["stand"], defaultAction: "stand", shadow: 0, side: false, talk: false, bounds: b, build, ...o,
});

export const photoAssetOf = (d: PhotoDef, cat: Cat = "photo"): AssetDef => ({
  id: d.id, name: d.name, cat, layer: "ground", scale: 1, defaultY: 600, actions: d.rig ? RIG_ACTIONS : PHOTO_ACTIONS, defaultAction: "stand", shadow: Math.round((d.w / d.h) * (d.hgt ?? 330) * 0.35), side: false, talk: true,
  atlasKey: d.key, bounds: photoBounds(d), build: (p) => photoShapes(d, p),
});
const veh = (id: string, name: string, build: (p: Pose) => Shape[], w: number, top = 190): AssetDef => prop(id, name, "vehicle", [-w - 20, -top, w + 30, 8], build, { actions: ["stand", "walk"], side: true, shadow: w, scale: 1 });
const mk = (id: string, name: string, build: (p: Pose) => Shape[], b: [number, number, number, number], o: Partial<AssetDef> = {}): AssetDef => prop(id, name, o.cat ?? "market", b, build, o);

export const ASSETS: AssetDef[] = [
  // প্রকৃতি
  prop("tree", "গাছ", "nature", [-130, -320, 130, 8], P.tree, { shadow: 60, scale: 0.9 }),
  prop("flower", "ফুল", "nature", [-40, -125, 40, 8], P.flower, { scale: 0.9 }),
  prop("grass", "ঘাস", "nature", [-60, -70, 60, 8], P.grass),
  prop("mountain", "পাহাড়", "nature", [-240, -260, 270, 8], P.mountain, { layer: "back", scale: 1.3, defaultY: 430 }),
  prop("sun", "সূর্য", "nature", [-100, -100, 100, 100], P.sun, { layer: "back", scale: 0.9, defaultY: 110 }),
  prop("cloud", "মেঘ", "nature", [-120, -80, 120, 40], P.cloud, { layer: "back", scale: 1, defaultY: 100 }),
  // মানুষ
  human("boy", "ছেলে", 1, -320), human("girl", "মেয়ে", 1, -320), human("kid", "শিশু", 0.9, -350), human("man", "পুরুষ", 1.1, -320),
  human("woman", "মহিলা", 1.05, -330), human("elder", "বৃদ্ধ", 1.05, -320), human("farmer", "কৃষক", 1.1, -350), human("teacher", "শিক্ষক", 1.1, -320),
  // প্রাণী
  animal("cow", "গরু", 0.9), animal("goat", "ছাগল", 1), animal("dog", "কুকুর", 1), animal("cat", "বিড়াল", 1), animal("elephant", "হাতি", 0.85), animal("horse", "ঘোড়া", 0.95), animal("monkey", "বানর", 1),
  // পাখি
  bird("crow", "কাক", 1), bird("parrot", "টিয়া", 1), bird("pigeon", "কবুতর", 1), bird("duck", "হাঁস", 1), bird("hen", "মুরগি", 1),
  // হিন্দু দেবদেবী (শ্রদ্ধাপূর্ণ কার্টুন) ও তাঁদের বাহন
  ...DEITY_LIST.map((d) => deity(d.id, d.name, d.scale)),
  vahanaQ("lion", "সিংহ (দুর্গার বাহন)", 1), vahanaQ("mouse", "ইঁদুর (গণেশের বাহন)", 1.4), vahanaQ("bull", "নন্দী (শিবের বাহন)", 0.95),
  vahanaB("owl", "পেঁচা (লক্ষ্মীর বাহন)", 1.2), vahanaB("peacock", "ময়ূর (কার্তিকের বাহন)", 1.2), vahanaB("swan", "রাজহংস (সরস্বতীর বাহন)", 1.2), vahanaB("garuda", "গরুড় (বিষ্ণুর বাহন)", 1.1, "fly"),
  // নতুন স্টাইল (ছবি-ভিত্তিক প্রিমিয়াম চরিত্র) — আগের চরিত্র অক্ষত
  ...SPRITE_LIST.map(sprite),
  // বস্তু
  prop("car", "গাড়ি", "object", [-120, -125, 125, 8], P.car, { actions: ["stand", "walk"], shadow: 110, side: true, scale: 1 }),
  prop("bus", "বাস", "object", [-155, -135, 155, 8], P.bus, { actions: ["stand", "walk"], shadow: 150, side: true, scale: 0.95 }),
  prop("rickshaw", "রিকশা", "object", [-115, -175, 110, 8], P.rickshaw, { actions: ["stand", "walk"], shadow: 105, side: true }),
  prop("bicycle", "সাইকেল", "object", [-110, -115, 110, 8], P.bicycle, { actions: ["stand", "walk"], shadow: 95, side: true }),
  prop("boat", "নৌকা", "object", [-130, -120, 150, 20], P.boat, { actions: ["stand", "walk"], shadow: 0, side: true, scale: 1.1 }),
  prop("table", "টেবিল", "object", [-85, -120, 85, 8], P.table, { shadow: 80 }),
  prop("chair", "চেয়ার", "object", [-40, -138, 40, 8], P.chair, { shadow: 40 }),
  prop("bed", "খাট", "object", [-125, -115, 125, 8], P.bed, { shadow: 115 }),
  prop("sofa", "সোফা", "object", [-135, -115, 135, 8], P.sofa, { shadow: 120 }),
  prop("almirah", "আলমারি", "object", [-65, -200, 65, 8], P.almirah, { shadow: 55 }),
  prop("ball", "বল", "object", [-35, -90, 35, 8], P.ball, { actions: ["stand", "walk", "jump"], shadow: 28, scale: 1 }),
  prop("kite", "ঘুড়ি", "object", [-45, -190, 45, 10], P.kite, { layer: "back", defaultY: 300 }),
  prop("doll", "পুতুল", "object", [-35, -125, 35, 8], P.doll, { shadow: 22, actions: ["stand", "dance"], scale: 1.1 }),
  prop("train", "খেলনা ট্রেন", "object", [-135, -115, 135, 8], P.toyTrain, { actions: ["stand", "walk"], shadow: 120, side: true }),
  prop("lattu", "লাটিম", "object", [-35, -100, 35, 8], P.lattu, { actions: ["stand", "dance"], shadow: 22, scale: 1.2 }),
  prop("umbrella", "ছাতা", "object", [-95, -215, 95, 8], P.umbrella, { shadow: 0 }),
  // আপনার নিজের আঁকা ছবির চরিত্র
  photoAssetOf({ id: "ub_boy", name: "ছেলে (আপনার ছবি)", key: "ub_boy", w: 458, h: 640, hgt: 300 }), photoAssetOf({ id: "ub_man", name: "গোঁফওয়ালা পুরুষ (আপনার ছবি)", key: "ub_man", w: 488, h: 640, hgt: 330 }), photoAssetOf({ id: "ub_chele", name: "ছেলে (নতুন স্টাইল)", key: "ub_chele_rig", rig: RIGS.ub_chele, w: 182, h: 546, hgt: 240 }), photoAssetOf({ id: "ub_meye", name: "মেয়ে (নতুন স্টাইল)", key: "ub_meye_rig", rig: RIGS.ub_meye, w: 184, h: 495, hgt: 222 }), photoAssetOf({ id: "ub_dadu", name: "দাদু (গোঁফ, গামছা)", key: "ub_dadu_rig", rig: RIGS.ub_dadu, w: 354, h: 900, hgt: 340 }), photoAssetOf({ id: "ub_thakuma", name: "ঠাকুমা (লাঠি হাতে)", key: "ub_thakuma", w: 469, h: 900, hgt: 295 }),
  // প্রো স্টাইল (নমুনা)
  human("p_man", "প্রো পুরুষ (নমুনা)", 1.1, -330), human("p_boy", "প্রো ছেলে (নমুনা)", 1.05, -330),
  // নতুন চরিত্র (পুজো, বাজার, গান)
  human("priest", "পুরোহিত", 1.1, -330), human("fruit_seller", "ফল বিক্রেতা", 1.1, -330), human("veg_seller", "সবজি বিক্রেতা", 1.05, -330), human("fish_seller", "মাছ বিক্রেতা", 1.1, -330),
  human("shopkeeper", "দোকানদার", 1.1, -330), human("customer", "ক্রেতা (পুরুষ)", 1.05, -330), human("customer_f", "ক্রেতা (মহিলা)", 1.05, -330),
  human("singer", "গায়ক", 1.05, -330), human("singer_f", "গায়িকা", 1.05, -330), human("bhakta", "ভক্ত (বৃদ্ধ)", 1.05, -320),
  // যানবাহন (চালকসহ)
  veh("ride_cycle_boy", "সাইকেল চালক ছেলে", V.cycleRider("boy"), 100), veh("ride_cycle_girl", "সাইকেল চালক মেয়ে", V.cycleRider("girl"), 100),
  veh("ride_scooty_girl", "স্কুটি চালক মেয়ে", V.scootyRider("girl", "#e63946"), 100), veh("ride_scooty_boy", "স্কুটি চালক ছেলে", V.scootyRider("boy", "#2a9d8f"), 100),
  veh("ride_bike_boy", "মোটরসাইকেল চালক ছেলে", V.motoRider("boy", "#d62828"), 110), veh("ride_bike_man", "মোটরসাইকেল চালক পুরুষ", V.motoRider("man", "#1d3557"), 110),
  veh("auto", "অটো (চালকসহ)", V.autoDriver, 125, 200), veh("car_driver", "গাড়ি (চালকসহ)", V.carDriver, 120), veh("bus_driver", "বাস (চালকসহ)", V.busDriver, 155), veh("truck", "ট্রাক (চালকসহ)", V.truck, 175, 160),
  // বাজার
  mk("fruit_van", "ফলের ভ্যান", V.fruitVan, [-125, -125, 155, 8], { actions: ["stand", "walk"], side: true, shadow: 130 }), mk("handcart", "ঠেলাগাড়ি (ফল)", V.handcart, [-105, -150, 145, 8], { actions: ["stand", "walk"], side: true, shadow: 90 }),
  mk("fruit_stall", "ফলের দোকান", () => V.fruitStall(), [-145, -205, 145, 8], { shadow: 130 }), mk("veg_basket", "সবজির ঝুড়ি", () => V.veggieBasket(), [-55, -80, 55, 8], { shadow: 40 }),
  mk("fish_tray", "মাছের ট্রে", () => V.fishTray(), [-75, -60, 75, 8], { shadow: 60 }), mk("scale", "দাঁড়িপাল্লা", () => V.weighScale(), [-90, -130, 90, 8], { shadow: 55 }),
  // মন্দির
  mk("t_diya", "প্রদীপ", V.diyaProp, [-30, -60, 30, 8], { cat: "temple" }), mk("t_bell", "মন্দিরের ঘণ্টা", V.bellProp, [-60, -240, 60, 8], { cat: "temple", layer: "back", defaultY: 300 }),
  mk("t_incense", "ধূপ", V.incense, [-35, -170, 35, 8], { cat: "temple" }), mk("t_thali", "পুজোর থালা", () => V.thaliProp(), [-50, -40, 50, 8], { cat: "temple" }),
  mk("t_altar", "বেদি ও বিগ্রহ", V.altar, [-115, -250, 115, 8], { cat: "temple", shadow: 100 }), mk("t_asana", "আসন", () => V.asana(), [-65, -20, 65, 8], { cat: "temple" }),
  mk("t_harmonium", "হারমোনিয়াম", () => V.harmonium(), [-70, -80, 70, 8], { cat: "temple", shadow: 55 }), mk("t_garland", "ফুলের মালা", () => V.flowerGarland(), [-100, -125, 100, 8], { cat: "temple" }),
  // মঞ্চ
  mk("s_stage", "মঞ্চ", () => V.stage(), [-195, -255, 195, 8], { cat: "stage", shadow: 0 }), mk("s_mic", "মাইক স্ট্যান্ড", () => V.micStand(), [-30, -185, 30, 8], { cat: "stage", shadow: 20 }),
  mk("s_speaker", "স্পিকার", () => V.speaker(), [-40, -125, 40, 8], { cat: "stage", shadow: 35 }), mk("s_tabla", "তবলা", () => V.tabla(), [-55, -80, 55, 8], { cat: "stage", shadow: 45 }),
  mk("s_bench", "বেঞ্চ (দর্শক)", () => V.bench(), [-95, -115, 95, 8], { cat: "stage", shadow: 80 }),
];

export const BG_ASSETS = BACKGROUNDS;
export const getAsset = (id: string) => ASSETS.find((a) => a.id === id);
export const getBg = (id: string) => BACKGROUNDS.find((b) => b.id === id) ?? videoBgDef(id) ?? BACKGROUNDS[0];
export const TOTAL_ASSETS = ASSETS.length + BACKGROUNDS.length;
export const CATS: { id: Cat; name: string }[] = [
  { id: "bg", name: "ব্যাকগ্রাউন্ড" }, { id: "human", name: "মানুষ" }, { id: "animal", name: "প্রাণী" },
  { id: "bird", name: "পাখি" }, { id: "nature", name: "প্রকৃতি" }, { id: "object", name: "বস্তু" }, { id: "hindu", name: "হিন্দু দেবদেবী" }, { id: "photo", name: "আমার ছবির চরিত্র" }, { id: "vehicle", name: "যানবাহন" }, { id: "market", name: "বাজার" }, { id: "temple", name: "মন্দির ও পুজো" }, { id: "stage", name: "মঞ্চ ও গান" }, { id: "style2", name: "নতুন স্টাইল" },
];
