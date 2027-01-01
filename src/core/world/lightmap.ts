// Цвет света на экране (lightmap.fsh, LightmapRenderStateExtractor): таблица 16×16 — свет блоков × свет неба. Одно место для времени суток, «Тьмы», боссов и ночного зрения
export type Glow = { /** цвет неба */ sky: number[], /** его сила, 0,24…1 */ k: number, /** сколько в нём солнца: столько и видно теней */ sun: number, /** свет, что есть всегда: в обычном мире почти чёрный, в Незере — бурый, ночное зрение — серый 0,6 */ dim: number[],
  /** «Тьма» вычитает */ dark: number, /** тень босса, 0…1 */ boss: number, /** ползунок яркости */ bright: number };
const TINT = [1, 216 / 255, 140 / 255], BOSS = [.7, .6, .6], curve = (v: number) => v / (4 - 3 * v), clamp = (v: number) => Math.max(0, Math.min(1, v));
/** out — 16×16 по 4 байта: цвет и доля солнца в нём */
export function lightmap(g: Glow, out: Uint8Array) {
  for (let s = 0; s < 16; s++) for (let b = 0; b < 16; b++) {
    const sk = curve(s / 15) * g.k, bl = curve(b / 15) * 1.4, w = .9 * (2 * b / 15 - 1) ** 2, raw = [0, 1, 2].map(i => g.dim[i] + g.sky[i] * sk + (TINT[i] + (1 - TINT[i]) * w) * bl);
    const c = raw.map((v, i) => clamp(v * (1 + (BOSS[i] - 1) * g.boss) - g.dark)), m = Math.max(...c), up = m ? (1 - (1 - m) ** 4) / m : 1, o = (s * 16 + b) * 4;
    c.forEach((v, i) => { out[o + i] = Math.round(clamp(v * (1 + (up - 1) * g.bright)) * 255); }); out[o + 3] = Math.round(g.sun * g.sky[1] * sk / raw[1] * 255);
  }
  return out;
}
