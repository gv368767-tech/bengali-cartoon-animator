// স্বয়ংক্রিয় রিগিং: স্বচ্ছ-ব্যাকগ্রাউন্ড PNG-র সিলুয়েট দেখে মাথা, দুই হাত (কাঁধ+কনুই), দুই পা আলাদা করে।
// কোনো AI-মডেল/নেটওয়ার্ক লাগে না (খাঁটি পিক্সেল-বিশ্লেষণ)। সামনে-মুখ করে দাঁড়ানো চরিত্রে সবচেয়ে ভালো কাজ করে।
// ফল: একটি অ্যাটলাস-ছবি (অংশগুলো আলাদা, কাটা-জায়গা ভরা) + Rig (অংশ, কব্জা, মুখের জায়গা)। শনাক্ত না হলে null (অ্যাপ আগের পুতুলে ফিরে যায়)।
import type { Rig, RigPart } from "../art/rigChar";

const A_T = 48;
type Out = { rig: Rig; atlas: Uint8Array; aw: number; ah: number; notes: string[] };
/** প্রতিটি অংশের অবস্থা: শনাক্ত হয়েছে কি না, কেন না, আর কাটাটা অনুমানে কি না */
export type PartStatus = { id: string; label: string; ok: boolean; guess: boolean; reason: string; w: number; h: number; px: number };
export type RigDiag = { ok: boolean; errors: string[]; notes: string[]; status: PartStatus[]; W: number; H: number; labels: Uint8Array | null; rig: Rig | null; atlas: Uint8Array | null; aw: number; ah: number; metrics: Record<string, number> };
/** বাঁ/ডান = ছবির বাঁ/ডান দিক (দর্শকের দিক) */
export const PART_LABELS: [string, string][] = [
  ["head", "মাথা (Head)"], ["base", "ধড় (Body)"],
  ["armUL", "বাঁ হাত–উপর (Left Upper Arm)"], ["armFL", "বাঁ হাত–নিচ (Left Forearm)"],
  ["armUR", "ডান হাত–উপর (Right Upper Arm)"], ["armFR", "ডান হাত–নিচ (Right Forearm)"],
  ["legL", "বাঁ পা (Left Leg)"], ["legR", "ডান পা (Right Leg)"],
];

function components(op: Uint8Array, W: number, H: number) {
  const lab = new Int32Array(W * H), sizes: number[] = [0], stack = new Int32Array(W * H); let n = 0;
  for (let i0 = 0; i0 < W * H; i0++) {
    if (!op[i0] || lab[i0]) continue;
    n++; let sp = 0, cnt = 0; stack[sp++] = i0; lab[i0] = n;
    while (sp) { const i = stack[--sp]; cnt++; const x = i % W, y = (i / W) | 0;
      if (x > 0 && op[i - 1] && !lab[i - 1]) { lab[i - 1] = n; stack[sp++] = i - 1; }
      if (x < W - 1 && op[i + 1] && !lab[i + 1]) { lab[i + 1] = n; stack[sp++] = i + 1; }
      if (y > 0 && op[i - W] && !lab[i - W]) { lab[i - W] = n; stack[sp++] = i - W; }
      if (y < H - 1 && op[i + W] && !lab[i + W]) { lab[i + W] = n; stack[sp++] = i + W; } }
    sizes.push(cnt);
  }
  return { lab, sizes };
}
// চতুষ্কোণ-খোলা (erode→dilate): সরু জিনিস (লাঠি, আঙুল) মুছে শুধু শরীরের মূল অংশ রাখে — মাপ-নির্ণয়ে লাগে
function boxFilter(src: Uint8Array, W: number, H: number, r: number, wantMax: boolean): Uint8Array {
  const tmp = new Uint8Array(W * H), out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { let c = 0; const o = y * W;
    for (let x = -r; x < W; x++) { const a = x + r, b = x - r - 1; if (a < W) c += src[o + a]; if (b >= 0) c -= src[o + b]; if (x >= 0) tmp[o + x] = wantMax ? (c > 0 ? 1 : 0) : (c === Math.min(W - 1, x + r) - Math.max(0, x - r) + 1 ? 1 : 0); } }
  for (let x = 0; x < W; x++) { let c = 0;
    for (let y = -r; y < H; y++) { const a = y + r, b = y - r - 1; if (a < H) c += tmp[a * W + x]; if (b >= 0) c -= tmp[b * W + x]; if (y >= 0) out[y * W + x] = wantMax ? (c > 0 ? 1 : 0) : (c === Math.min(H - 1, y + r) - Math.max(0, y - r) + 1 ? 1 : 0); } }
  return out;
}
const median = (a: number[], i: number, w: number) => { const s: number[] = []; for (let k = -w; k <= w; k++) { const j = i + k; if (j >= 0 && j < a.length && a[j] >= 0) s.push(a[j]); } s.sort((p, q) => p - q); return s.length ? s[s.length >> 1] : -1; };

function analyze(px: Uint8Array, W: number, H: number): RigDiag {
  const notes: string[] = [], errors: string[] = [], metrics: Record<string, number> = {};
  const early = (msg: string): RigDiag => ({ ok: false, errors: [msg], notes, W, H, labels: null, rig: null, atlas: null, aw: 0, ah: 0, metrics,
    status: PART_LABELS.map(([id, label]) => ({ id, label, ok: false, guess: false, reason: msg, w: 0, h: 0, px: 0 })) });
  const op = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) op[i] = px[i * 4 + 3] >= A_T ? 1 : 0;
  const { lab, sizes } = components(op, W, H); let big = 0; for (let i = 1; i < sizes.length; i++) if (sizes[i] > big) big = sizes[i];
  if (big < 400) return early("ছবিতে চরিত্র প্রায় নেই (স্বচ্ছ নয় এমন পিক্সেল খুব কম)");
  const fig = new Uint8Array(W * H); const okc = sizes.map((s) => s >= big * 0.06); for (let i = 0; i < W * H; i++) fig[i] = op[i] && okc[lab[i]] ? 1 : 0;
  // বাউন্ডিং বক্স (শরীর)
  let top = H, bottom = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (fig[y * W + x]) { if (y < top) top = y; if (y > bottom) bottom = y; }
  const bh = bottom - top + 1; metrics.bh = bh; metrics.W = W; if (bh < 60) return early("চরিত্র খুব ছোট (৬০ পিক্সেলের কম উঁচু)"); if (bh < W * 1.6) return early("চরিত্র বসা বা খুব চওড়া (উচ্চতা প্রস্থের ১.৬ গুণের কম): সামনে-মুখ করে দাঁড়ানো পুরো-শরীরের ছবি লাগবে");
  const r = Math.max(2, Math.round(bh * 0.012));
  const core = boxFilter(boxFilter(fig, W, H, r, false), W, H, r, true);
  const xl = new Array<number>(H).fill(-1), xr = new Array<number>(H).fill(-1), cw = new Array<number>(H).fill(0);
  for (let y = 0; y < H; y++) { let a = -1, b = -1, c = 0; for (let x = 0; x < W; x++) if (core[y * W + x]) { if (a < 0) a = x; b = x; c++; } xl[y] = a; xr[y] = b; cw[y] = c; }
  const smooth = (y: number) => { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const j = y + k; if (j >= 0 && j < H) { s += cw[j]; n++; } } return s / n; };
  const ws = (y: number) => smooth(y);
  // মাথা ও ঘাড়
  const y0 = top + Math.round(bh * 0.03), y1 = top + Math.round(bh * 0.22); let hy = y0; for (let y = y0; y <= y1; y++) if (ws(y) > ws(hy)) hy = y;
  const headMax = ws(hy); let neck = -1, nw = 1e9;
  for (let y = hy + Math.round(bh * 0.03); y <= top + Math.round(bh * 0.36); y++) { const w = ws(y); if (w < nw) { nw = w; neck = y; } }
  if (neck < 0 || nw > headMax * 0.9) { neck = top + Math.round(bh * 0.2); notes.push("ঘাড় অনুমানে"); }
  // শরীরের মাঝ: মাথার সারিগুলোর গড়
  let sxm = 0, sn = 0; for (let y = top; y < neck; y++) for (let x = 0; x < W; x++) if (core[y * W + x]) { sxm += x; sn++; }
  const cx = sn ? sxm / sn : W / 2;
  const headH = neck - top; let headW = 0; for (let y = top; y < neck; y++) headW = Math.max(headW, cw[y]);
  // কাঁধের প্রস্থ
  let Sw = 0; for (let y = neck; y <= neck + Math.round(bh * 0.14); y++) Sw = Math.max(Sw, cw[y]);
  if (Sw < headW * 0.9) Sw = headW;
  const sy = neck + Math.max(2, Math.round(bh * 0.03));
  const defBottom = Math.round(neck + 0.46 * (bottom - neck)), limit = Math.round(neck + 0.62 * (bottom - neck));
  const ov = Math.max(3, Math.round(bh * 0.012));
  // পা: নিচ থেকে ওপরে — যতক্ষণ দুটি আলাদা অংশ
  const runsAt = (y: number) => { let n = 0, inRun = false, len = 0; for (let x = 0; x < W; x++) { const v = core[y * W + x] === 1; if (v) { if (!inRun) { inRun = true; len = 0; } len++; } else if (inRun) { inRun = false; if (len >= 3) n++; } } if (inRun && len >= 3) n++; return n; };
  let legY = -1; { let y = bottom; while (y > top + bh * 0.75 && runsAt(y) < 2) y--; const ys = y; while (y > top + bh * 0.45 && (runsAt(y) >= 2 || runsAt(y - 1) >= 2 || runsAt(y - 2) >= 2)) y--; if (ys - y >= bh * 0.07 && runsAt(ys) >= 2) legY = y + 1; }
  let skirt = false; if (legY < 0) { legY = bottom - Math.round(bh * 0.15); skirt = true; notes.push("পা আলাদা নয়: নিচের অংশ ভাগ করা"); }
  // পায়ের ভাগ-রেখা: legY-র ঠিক নিচের ফাঁকের মাঝ (না পেলে শরীরের মাঝ)
  let splitX = cx; { const y = Math.min(bottom - 1, legY + Math.max(2, Math.round(bh * 0.015))); let gs = -1, ge = -1, best = 0, st = -1, seenF = false; for (let x = Math.max(0, Math.round(cx - Sw * 0.6)); x < Math.min(W, Math.round(cx + Sw * 0.6)); x++) { const v = core[y * W + x] === 1; if (v) seenF = true; if (!v && st < 0 && seenF) st = x; if (v && st >= 0) { if (x - st > best) { best = x - st; gs = st; ge = x; } st = -1; } } if (best >= 2) splitX = (gs + ge) / 2; }
  // পুরো সিলুয়েটের সারি-সীমা (আঙুল/হাতসহ)
  const xfl = new Array<number>(H).fill(-1), xfr = new Array<number>(H).fill(-1);
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) if (fig[y * W + x]) { xfl[y] = x; break; } for (let x = W - 1; x >= 0; x--) if (fig[y * W + x]) { xfr[y] = x; break; } }
  // মুখের ত্বক ও চুলের রং: হাতের শেষ আর ঝুলে-থাকা বেণী চিনতে
  const med3 = (a: number[]) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
  const sampleMed = (ya: number, yb: number, xa: number, xb: number): [number, number, number] | null => { const r: number[] = [], g: number[] = [], b: number[] = []; for (let y = Math.max(0, ya); y <= Math.min(H - 1, yb); y++) for (let x = Math.max(0, xa); x <= Math.min(W - 1, xb); x++) { const i = y * W + x; if (fig[i] && px[i * 4 + 3] > 200) { r.push(px[i * 4]); g.push(px[i * 4 + 1]); b.push(px[i * 4 + 2]); } } return r.length > 30 ? [med3(r), med3(g), med3(b)] : null; };
  const skin = sampleMed(top + Math.round(headH * 0.45), top + Math.round(headH * 0.85), Math.round(cx - headW * 0.22), Math.round(cx + headW * 0.22));
  const hair = sampleMed(top + Math.round(headH * 0.03), top + Math.round(headH * 0.2), Math.round(cx - headW * 0.3), Math.round(cx + headW * 0.3));
  const dist = (i: number, c: [number, number, number]) => Math.abs(px[i * 4] - c[0]) + Math.abs(px[i * 4 + 1] - c[1]) + Math.abs(px[i * 4 + 2] - c[2]);
  // ত্বক = মুখের রঙের কাছাকাছি এবং একই ধাঁচের রঙ (লাল-সবুজ-নীলের ব্যবধান): গোলাপি জামা/সাদা কাপড় ত্বক ধরা পড়ে না
  const warm = (i: number) => px[i * 4 + 1] - px[i * 4 + 2];
  const skinHue = (i: number) => !skin || warm(i) >= (skin[1] - skin[2]) * 0.4 - 5;
  const isSkin = (i: number) => !!skin && fig[i] === 1 && px[i * 4 + 3] > 150 && dist(i, skin) < 90 && skinHue(i);
  metrics.skin = skin ? 1 : 0;
  let hairTail: Uint8Array | null = null;
  if (skin && hair && Math.abs(hair[0] - skin[0]) + Math.abs(hair[1] - skin[1]) + Math.abs(hair[2] - skin[2]) > 90) {
    const isH = (i: number) => fig[i] === 1 && px[i * 4 + 3] > 150 && dist(i, hair) < 80;
    const mark = new Uint8Array(W * H), st: number[] = []; let cnt = 0, area = 0; for (let i = 0; i < W * H; i++) if (fig[i]) area++;
    const yLim = Math.min(H - 1, neck + Math.round(bh * 0.30)), yMin = Math.max(0, neck - 2);
    for (let y = yMin; y <= Math.min(H - 1, neck + 1); y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (isH(i) && !mark[i]) { mark[i] = 1; st.push(i); } }
    while (st.length) { const i = st.pop()!; cnt++; const x = i % W, y = (i / W) | 0;
      for (const j of [i - 1, i + 1, i - W, i + W]) { if (j < 0 || j >= W * H) continue; const jx = j % W, jy = (j / W) | 0; if (Math.abs(jx - x) > 1 || jy > yLim || jy < yMin || mark[j] || !isH(j)) continue; mark[j] = 1; st.push(j); } }
    if (cnt > 20 && cnt < area * 0.10) { hairTail = mark; notes.push("ঝুলে-থাকা চুল/বেণী ধড়ের সঙ্গে থাকবে, হাতের সঙ্গে নড়বে না"); }
  }
  // প্রতিটি হাতের শেষ: বাইরের ধারে ত্বকের রং যতদূর নেমেছে (হাত/কব্জি/আঙুল)
  const limitA = skirt ? limit : Math.min(limit, legY - 1);
  const armSpan = (side: -1 | 1): { first: number; last: number } => { const dir = side < 0 ? 1 : -1, band = Math.max(4, Math.round(Sw * 0.35)), need = Math.max(3, Math.round(Sw * 0.03)); let last = -1, first = -1;
    for (let y = sy + Math.round(bh * 0.08); y <= limitA; y++) { const lo = side < 0 ? xfl[y] : xfr[y]; if (lo < 0) continue; let c = 0; for (let k = 0; k < band; k++) { const x = lo + dir * k; if (x < 0 || x >= W) break; if (isSkin(y * W + x)) c++; } if (c >= need) { if (first < 0) first = y; last = y; } }
    return { first, last }; };
  const spL = armSpan(-1), spR = armSpan(1);
  const minEnd = Math.round(neck + 0.30 * (bottom - neck)), endPad = Math.max(2, Math.round(bh * 0.012));
  const endOf = (side: -1 | 1) => { const e = (side < 0 ? spL : spR).last; return e >= minEnd ? Math.min(limitA, e + endPad) : Math.min(limitA, defBottom); };
  const abL = endOf(-1), abR = endOf(1), elbowL = Math.round((sy + abL) / 2), elbowR = Math.round((sy + abR) / 2);
  metrics.armEndL = abL; metrics.armEndR = abR;
  // কবজির নিচে শুধু ত্বক-সদৃশ (বা কালো কিনারা) পিক্সেল হাতের অংশ: ঘাঘরা/জামার ঝোলা অংশ হাতের সঙ্গে নড়বে না
  const skinFromL = spL.first >= 0 && spL.last >= minEnd ? spL.first + endPad : 1e9, skinFromR = spR.first >= 0 && spR.last >= minEnd ? spR.first + endPad : 1e9;
  const armOk = (i: number) => !skin || (dist(i, skin) < 120 && skinHue(i)) || px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2] < 120;
  // কিনারার জোর: ফাঁক বা রঙ-বদল (আস্তিন/ত্বক/জামা)। ধড়-হাতের সীমা খুঁজতে
  const edgeAt = (y: number, x: number): number => { if (x < 1 || x >= W - 1) return 0; const a = (y * W + x - 1) * 4, b = (y * W + x + 1) * 4; const aa = px[a + 3] >= A_T, bb = px[b + 3] >= A_T; if (aa !== bb) return 1; if (!aa) return 0.6; const d = Math.abs(px[a] - px[b]) + Math.abs(px[a + 1] - px[b + 1]) + Math.abs(px[a + 2] - px[b + 2]); return Math.min(1, d / 80); };
  // হাতের কাটা-রেখা: ওপর থেকে নিচে সবচেয়ে জোরালো কিনারা ধরে একটানা পথ (ডাইনামিক প্রোগ্রামিং), পছন্দের জায়গা থেকে বেশি সরলে জরিমানা
  const seamCut = (side: -1 | 1, y1: number) => {
    const dir = side < 0 ? 1 : -1, y0 = sy, n = Math.max(1, y1 - y0 + 1), kmin = Math.max(2, Math.round(Sw * 0.07)), kmax = Math.max(kmin + 2, Math.round(Sw * 0.40)), k0 = Math.round(Sw * 0.20);
    const INF = 1e9, cost = new Float32Array(n * W).fill(INF), from = new Int8Array(n * W), lo = (y: number) => (side < 0 ? xfl[y] : xfr[y]);
    for (let r = 0; r < n; r++) { const y = y0 + r, l = lo(y); if (l < 0) continue;
      for (let k = kmin; k <= kmax; k++) { const x = l + dir * k; if (x < 1 || x >= W - 1) continue;
        const own = -edgeAt(y, x) + 6 * ((k - k0) / Sw) ** 2; let best = 0, bf = 0;
        if (r > 0) { best = INF; for (let d = -2; d <= 2; d++) { const q = x + d; if (q < 0 || q >= W) continue; const c = cost[(r - 1) * W + q] + 0.03 * Math.abs(d); if (c < best) { best = c; bf = d; } } if (best >= INF) { best = 0; bf = 0; } }
        cost[r * W + x] = own + best; from[r * W + x] = bf; } }
    const cut = new Array<number>(H).fill(-1); let bx = -1, bc = INF; for (let x = 0; x < W; x++) if (cost[(n - 1) * W + x] < bc) { bc = cost[(n - 1) * W + x]; bx = x; }
    let eSum = 0, eN = 0;
    if (bx >= 0) for (let r = n - 1; r >= 0; r--) { cut[y0 + r] = bx; eSum += edgeAt(y0 + r, bx); eN++; bx += from[r * W + bx]; }
    else for (let y = y0; y <= y1; y++) if (lo(y) >= 0) cut[y] = lo(y) + dir * k0;
    const sm = cut.map((_, i) => (cut[i] >= 0 ? median(cut, i, 4) : -1));
    const gap = sm.map((c, y) => c >= 0 && px[(y * W + c) * 4 + 3] < A_T);
    const dm = gap.map((_, i) => { let c = 0, m = 0; for (let k = -4; k <= 4; k++) { const j = i + k; if (j >= 0 && j < H && sm[j] >= 0) { m++; if (gap[j]) c++; } } return m > 0 && c * 2 > m; });
    return { cut: sm, det: dm, edge: eN ? eSum / eN : 0 };
  };
  const AL = seamCut(-1, abL), AR = seamCut(1, abR);
  if (Math.min(abL, abR) - sy < bh * 0.12) return early("হাতের জায়গা পাওয়া যায়নি (ধড় খুব ছোট)");

  // লেবেল: 1 মাথা, 2/3 বাঁ হাত (উপর/নিচ), 4/5 ডান হাত, 6 বাঁ পা, 7 ডান পা; ov-সারি (ওভারল্যাপ) আলাদা চিহ্ন
  const L = new Uint8Array(W * H), fill = new Int32Array(W * H).fill(-1);
  const pxm = (x: number) => Math.max(0, Math.min(W - 1, x));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!fig[i]) continue;
    if (y < neck) { L[i] = 1; continue; }
    if (y >= legY) { L[i] = x < splitX ? 6 : 7; continue; }
    if (y >= sy && xfl[y] >= 0 && !(hairTail && hairTail[i])) {
      if (y <= abL && AL.cut[y] >= 0 && x < AL.cut[y] && (y < skinFromL || armOk(i))) { L[i] = y < elbowL ? 2 : 3; if (!AL.det[y] && AL.cut[y] - x <= 0.4 * (AL.cut[y] - xfl[y] + 1)) fill[i] = y * W + pxm(2 * AL.cut[y] - x); continue; }
      if (y <= abR && AR.cut[y] >= 0 && x > AR.cut[y] && (y < skinFromR || armOk(i))) { L[i] = y < elbowR ? 4 : 5; if (!AR.det[y] && x - AR.cut[y] <= 0.4 * (xfr[y] - AR.cut[y] + 1)) fill[i] = y * W + pxm(2 * AR.cut[y] - x); continue; }
    }
  }
  // ওভারল্যাপ-সারি: নতুন অংশে কপি হবে, কিন্তু ভিত্তিতেও থাকবে
  const inPart = (i: number, id: number) => L[i] === id;
  // অংশের বাইরের বাক্স
  const boxOf = (ids: number[], extraUp = 0) => { let a = W, b = H, c = -1, d = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const l = L[y * W + x]; if (l && ids.includes(l)) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } } return c < 0 ? null : { x0: a, y0: Math.max(0, b - extraUp), x1: c, y1: d }; };
  type PartPix = { id: string; par: string | null; ids: number[]; up: number; down: number; pv: [number, number] };
  const meanX = (ids: number[], ya: number, yb: number, dflt: number) => { let s = 0, n = 0; for (let y = ya; y <= yb; y++) for (let x = 0; x < W; x++) if (ids.includes(L[y * W + x])) { s += x; n++; } return n ? s / n : dflt; };
  const defs: PartPix[] = [];
  const legPv = (ids: number[]): [number, number] => [meanX(ids, legY, Math.min(bottom, legY + 3), cx), legY];
  defs.push({ id: "legL", par: null, ids: [6], up: ov, down: 0, pv: legPv([6]) }, { id: "legR", par: null, ids: [7], up: ov, down: 0, pv: legPv([7]) });
  defs.push({ id: "armUL", par: null, ids: [2], up: ov, down: 0, pv: [meanX([2], sy, sy + 3, cx - Sw * 0.4), sy] }, { id: "armFL", par: "armUL", ids: [3], up: ov, down: 0, pv: [meanX([2, 3], elbowL - 1, elbowL + 2, cx - Sw * 0.4), elbowL] });
  defs.push({ id: "armUR", par: null, ids: [4], up: ov, down: 0, pv: [meanX([4], sy, sy + 3, cx + Sw * 0.4), sy] }, { id: "armFR", par: "armUR", ids: [5], up: ov, down: 0, pv: [meanX([4, 5], elbowR - 1, elbowR + 2, cx + Sw * 0.4), elbowR] });
  defs.push({ id: "head", par: null, ids: [1], up: 0, down: ov, pv: [meanX([1], neck - 3, neck - 1, cx), neck] });
  // ভিত্তি-ছবি: সবকিছু যা অংশে নেই + ওভারল্যাপ + সংযুক্ত-হাতের জায়গায় ধড়ের রং
  const base = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { const a = px[i * 4 + 3]; if (a === 0) continue; const l = L[i];
    if (l === 0) { base.set(px.subarray(i * 4, i * 4 + 4), i * 4); continue; }
    if (fill[i] >= 0) { const j = fill[i]; if (px[j * 4 + 3] > 200) { base.set(px.subarray(j * 4, j * 4 + 4), i * 4); base[i * 4 + 3] = a; } }
  }
  // ওভারল্যাপ-সারিগুলো ভিত্তিতে রাখা
  const keepBase = (i: number) => { if (px[i * 4 + 3] > 0 && base[i * 4 + 3] === 0) base.set(px.subarray(i * 4, i * 4 + 4), i * 4); };
  const parts: { id: string; par: string | null; pv: [number, number]; x0: number; y0: number; w: number; h: number; pix: Uint8Array }[] = [];
  for (const d of defs) {
    const bx = boxOf(d.ids, d.up); if (!bx) continue;
    let { x0, y0, x1, y1 } = bx; y1 = Math.min(H - 1, y1 + d.down);
    // ওভারল্যাপ ধরতে বাক্সের চারপাশে একটু ফাঁক: শুধু ওপরের/নিচের সারি
    const w = x1 - x0 + 1, h = y1 - y0 + 1, pix = new Uint8Array(w * h * 4);
    const first = d.ids.length ? boxOf(d.ids)!.y0 : y0, last = boxOf(d.ids)!.y1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x; if (!fig[i]) continue; const l = L[i]; let take = d.ids.includes(l);
      // ওভারল্যাপ: পাশের অংশের কিছু সারি (ওপরে/নিচে) কপি
      if (!take && (y < first || y > last)) { if (d.id.startsWith("leg")) take = l === 0 && ((d.id === "legL") === (x < splitX)); else if (d.id.startsWith("arm")) take = (l === 0 || (d.id.startsWith("armF") && (l === 2 || l === 4))) && (d.id.endsWith("L") ? x < AL.cut[Math.min(Math.max(y, sy), abL)] : x > AR.cut[Math.min(Math.max(y, sy), abR)]); else if (d.id === "head") take = l === 0 || l === 6 || l === 7; }
      if (!take) continue; const o = ((y - y0) * w + (x - x0)) * 4; pix.set(px.subarray(i * 4, i * 4 + 4), o);
    }
    parts.push({ id: d.id, par: d.par, pv: d.pv, x0, y0, w, h, pix });
  }
  // ভিত্তির বাক্স
  { let a = W, b = H, c = -1, d2 = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (base[(y * W + x) * 4 + 3] > 0) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d2) d2 = y; }
    // ওভারল্যাপ সারি ভিত্তিতে: মাথার নিচ-ov, পায়ের ওপর-ov, হাতের ওপর-ov
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, l = L[i]; if (!l) continue; if ((l === 1 && y >= neck - ov) || ((l === 6 || l === 7) && y < legY + ov) || (l >= 2 && l <= 5 && y < sy + ov)) keepBase(i); }
    a = W; b = H; c = -1; d2 = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (base[(y * W + x) * 4 + 3] > 0) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d2) d2 = y; }
    const w = c - a + 1, h = d2 - b + 1, pix = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pix.set(base.subarray(((b + y) * W + a + x) * 4, ((b + y) * W + a + x) * 4 + 4), (y * w + x) * 4);
    parts.push({ id: "base", par: null, pv: [cx, bottom], x0: a, y0: b, w, h, pix });
  }
  // অ্যাটলাসে সাজানো (শেলফ-প্যাকিং)
  const pad = 2, order = parts.slice().sort((p, q) => q.h - p.h), maxW = Math.max(...parts.map((p) => p.w)), aw = Math.max(maxW + 2 * pad, Math.ceil(W * 0.9));
  let x = pad, y = pad, rowH = 0; const pos = new Map<string, [number, number]>();
  for (const p of order) { if (x + p.w + pad > aw) { x = pad; y += rowH + pad; rowH = 0; } pos.set(p.id, [x, y]); x += p.w + pad; rowH = Math.max(rowH, p.h); }
  const ah = y + rowH + pad, atlas = new Uint8Array(aw * ah * 4);
  for (const p of parts) { const [ux, uy] = pos.get(p.id)!; for (let yy = 0; yy < p.h; yy++) atlas.set(p.pix.subarray(yy * p.w * 4, (yy + 1) * p.w * 4), ((uy + yy) * aw + ux) * 4); }
  const rp: RigPart[] = parts.map((p) => { const [ux, uy] = pos.get(p.id)!; return { id: p.id, u: ux, v: uy, pw: p.w, ph: p.h, x: p.x0, y: p.y0, w: p.w, h: p.h, pv: [Math.round(p.pv[0] * 10) / 10, Math.round(p.pv[1] * 10) / 10], par: p.par }; });
  const rig: Rig = { v: 1, sw: W, sh: H, parts: rp, ground: bottom + 1, cx: Math.round(cx * 10) / 10, mouth: [Math.round(cx * 10) / 10, Math.round((neck - headH * 0.20) * 10) / 10, Math.round(headW * 0.17 * 10) / 10], legTop: legY, skirt, hasArms: rp.some((q) => q.id === "armUL") && rp.some((q) => q.id === "armUR") };
  // ---- মান-যাচাই: ব্যর্থ হলে লুকানো হয় না, কারণসহ ত্রুটি জমা হয় (অংশগুলো তবু দেখানো হয়)
  { let mx = 0, mn = 0; for (let y = neck; y < legY; y++) for (let x = 0; x < W; x++) if (core[y * W + x]) { mx += x; mn++; } const off = mn ? Math.abs(mx / mn - cx) / Sw : 0; metrics.off = Math.round(off * 1000) / 1000;
    if (off > 0.10) errors.push("৩/৪-কোণের বা বাঁকা ভঙ্গির চরিত্র: ধড় মাথার সোজা নিচে নেই, তাই সামনে-মুখ ধরে কাটা ভুল হবে"); }
  metrics.headRatio = Math.round((headH / bh) * 1000) / 1000; metrics.bh = bh;
  if (headH > bh * 0.45 || headH < bh * 0.08) errors.push("মাথা ও ধড়ের অনুপাত মানুষের মতো নয় (মাথা " + Math.round((headH / bh) * 100) + "%)");
  if (skirt && notes.includes("ঘাড় অনুমানে")) errors.push("পা আলাদা নয় এবং ঘাড়ও অস্পষ্ট: কাটার ওপর ভরসা কম");
  if (skirt) notes.push("পা-শরীর আলাদা না: শুধু পায়ের পাতা/নিচের অংশ নড়বে");
  // প্রতিটি অংশের অবস্থা
  const dL = AL.edge, dR = AR.edge; metrics.armEdgeL = Math.round(dL * 100) / 100; metrics.armEdgeR = Math.round(dR * 100) / 100;
  const minPx = Math.max(40, Math.round(W * H * 0.0008));
  const status: PartStatus[] = PART_LABELS.map(([id, label]) => {
    const q = parts.find((z) => z.id === id);
    if (!q) return { id, label, ok: false, guess: false, reason: "শনাক্ত হয়নি: এই অংশে কোনো পিক্সেল পাওয়া যায়নি", w: 0, h: 0, px: 0 };
    let n = 0; for (let i = 3; i < q.pix.length; i += 4) if (q.pix[i] > A_T) n++;
    if (n < minPx) return { id, label, ok: false, guess: false, reason: "খুব ছোট/প্রায় ফাঁকা (" + n + " পিক্সেল)", w: q.w, h: q.h, px: n };
    let guess = false, reason = "ঠিক আছে";
    if (id.startsWith("armU") || id.startsWith("armF")) { const f = id.endsWith("L") ? dL : dR; if (f < 0.22) { guess = true; reason = "ধড়-হাতের মাঝে স্পষ্ট রেখা/রঙ-বদল নেই: কাটা-রেখা অনুমানে বসানো"; } }
    if (id.startsWith("leg") && skirt) { guess = true; reason = "পা আলাদা দেখা যায় না: নিচের অংশ অনুমানে ভাগ করা"; }
    if (id === "head" && notes.includes("ঘাড় অনুমানে")) { guess = true; reason = "ঘাড় অস্পষ্ট: মাথার কাটা অনুমানে"; }
    return { id, label, ok: true, guess, reason, w: q.w, h: q.h, px: n };
  });
  for (const st of status) if (!st.ok) errors.push(st.label + ": " + st.reason);
  return { ok: errors.length === 0, errors, notes, status, W, H, labels: L, rig, atlas, aw, ah, metrics };
}

/** পরীক্ষার স্ক্রিনের জন্য: সফল/ব্যর্থ যা-ই হোক, অংশ, কারণ ও মাপ ফেরত দেয় */
export const autoRigDiag = (px: Uint8Array, W: number, H: number): RigDiag => analyze(px, W, H);
/** অ্যাপের ভেতরে ব্যবহারের জন্য: সব মান-যাচাই পাস করলে রিগ, নইলে null (পুরোনো পুতুলে ফিরে যায়) */
export function autoRig(px: Uint8Array, W: number, H: number): Out | null {
  const d = analyze(px, W, H); if (!d.ok || !d.rig || !d.atlas) return null;
  return { rig: d.rig, atlas: d.atlas, aw: d.aw, ah: d.ah, notes: d.notes };
}
/** লেবেল-মানচিত্র → রঙিন আধা-স্বচ্ছ ওভারলে (RGBA): প্রতিটি অংশ আলাদা রঙে */
export const LABEL_COLORS: [number, number, number][] = [[0, 0, 0], [255, 80, 80], [80, 160, 255], [60, 220, 140], [255, 200, 60], [200, 110, 255], [255, 140, 40], [40, 220, 220]];
export function labelOverlay(labels: Uint8Array, px: Uint8Array, W: number, H: number): Uint8Array {
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { const a = px[i * 4 + 3]; if (a < A_T) continue; const l = labels[i]; const c = l ? LABEL_COLORS[l] : [150, 150, 150], k = l ? 0.55 : 0.25;
    out[i * 4] = Math.round(px[i * 4] * (1 - k) + c[0] * k); out[i * 4 + 1] = Math.round(px[i * 4 + 1] * (1 - k) + c[1] * k); out[i * 4 + 2] = Math.round(px[i * 4 + 2] * (1 - k) + c[2] * k); out[i * 4 + 3] = 255; }
  return out;
}
