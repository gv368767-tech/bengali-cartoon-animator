import assert from "node:assert/strict";
import { charVoice, voiceRole } from "../src/lib/charVoice";
assert.equal(voiceRole("boy"), "boy"); assert.equal(voiceRole("girl"), "girl"); assert.equal(voiceRole("elder"), "elder"); assert.equal(voiceRole("ub_dadu"), "elder");
assert.equal(voiceRole("ub_thakuma"), "elderF"); assert.equal(voiceRole("woman"), "woman"); assert.equal(voiceRole("man"), "man"); assert.equal(voiceRole("kid"), "kid");
assert.equal(voiceRole("boy", "দাদু"), "elder", "চরিত্রের নাম অ্যাসেটের আগে"); assert.equal(voiceRole("woman", "ঠাকুমা"), "elderF"); assert.equal(voiceRole("man", "মিনি মেয়ে"), "girl");
assert.equal(voiceRole("n_durga"), "woman"); assert.equal(voiceRole("hanuman"), "deity"); assert.equal(voiceRole("dog"), "animal"); assert.equal(voiceRole("unknown_xyz"), "man");
const d = charVoice("elder"), b = charVoice("boy"), g = charVoice("girl");
assert.ok(d.pitch < b.pitch && b.pitch < g.pitch, "দাদু < ছেলে < মেয়ে"); assert.notEqual(g.variant, b.variant, "ছেলে/মেয়ের কণ্ঠ-ধরন আলাদা"); assert.equal(d.variant, b.variant === 0 ? 0 : b.variant);
console.log("✅ চরিত্র-কণ্ঠ: ছেলে/মেয়ে/দাদু আলাদা");
