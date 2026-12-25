// MD5 имени — зерно именованного случайного (RandomSupport.seedFromHashOf): две половины по 8 байт. Имена — латиница, короче 56 знаков хватает одного блока
const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21], K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
export function md5(text: string): [bigint, bigint] {
  if (text.length > 55) throw new Error('md5: длинное имя ' + text);
  const w = new Int32Array(16); for (let i = 0; i <= text.length; i++) w[i >> 2] |= (i < text.length ? text.charCodeAt(i) : 128) << i % 4 * 8; w[14] = text.length * 8;
  let a = 0x67452301, b = 0xefcdab89 | 0, c = 0x98badcfe | 0, d = 0x10325476;
  for (let i = 0; i < 64; i++) {
    const q = i >> 4, f = q === 0 ? b & c | ~b & d : q === 1 ? d & b | ~d & c : q === 2 ? b ^ c ^ d : c ^ (b | ~d), g = q === 0 ? i : q === 1 ? 5 * i + 1 & 15 : q === 2 ? 3 * i + 5 & 15 : 7 * i & 15;
    const t = a + f + K[i] + w[g] | 0, s = S[q * 4 + i % 4]; a = d; d = c; c = b; b = b + (t << s | t >>> 32 - s) | 0;
  }
  const out = new DataView(new ArrayBuffer(16)); [a + 0x67452301, b + 0xefcdab89, c + 0x98badcfe, d + 0x10325476].forEach((v, i) => out.setInt32(i * 4, v | 0, true));
  return [out.getBigUint64(0), out.getBigUint64(8)];
}
