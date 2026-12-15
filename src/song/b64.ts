// Uint8Array → base64 (বড় ফাইলের জন্য খণ্ডে; btoa-র ওপর নির্ভর করে না)।
const T = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function toBase64(u: Uint8Array): string {
  const n = u.length, outLen = Math.ceil(n / 3) * 4, codes = new Uint8Array(outLen);
  for (let i = 0, o = 0; i < n; i += 3, o += 4) {
    const a = u[i], b = i + 1 < n ? u[i + 1] : 0, c = i + 2 < n ? u[i + 2] : 0;
    codes[o] = T.charCodeAt(a >> 2); codes[o + 1] = T.charCodeAt(((a & 3) << 4) | (b >> 4));
    codes[o + 2] = i + 1 < n ? T.charCodeAt(((b & 15) << 2) | (c >> 6)) : 61; codes[o + 3] = i + 2 < n ? T.charCodeAt(c & 63) : 61;
  }
  const parts: string[] = []; for (let i = 0; i < outLen; i += 8192) parts.push(String.fromCharCode.apply(null, Array.from(codes.subarray(i, Math.min(outLen, i + 8192)))));
  return parts.join("");
}

export function fromBase64(str: string): Uint8Array {
  const clean = str.replace(/[^A-Za-z0-9+/]/g, ""), n = Math.floor((clean.length * 3) / 4), out = new Uint8Array(n);
  const v = (ch: string) => T.indexOf(ch);
  for (let i = 0, o = 0; i < clean.length; i += 4) {
    const a = v(clean[i]), b2 = v(clean[i + 1]), c = i + 2 < clean.length ? v(clean[i + 2]) : 0, d = i + 3 < clean.length ? v(clean[i + 3]) : 0;
    if (o < n) out[o++] = (a << 2) | (b2 >> 4); if (o < n) out[o++] = ((b2 & 15) << 4) | (c >> 2); if (o < n) out[o++] = ((c & 3) << 6) | d;
  }
  return out;
}
