// Свет за окном точного света (lightGrid.ts) — по столбцам: что видеокарта знает о земле дальше 47 блоков вверх или вниз от середины окна. Без three.js — для проверки.
// Столбец сверху вниз: открытое небо; T — где оно кончается (глухое, листва); ниже, до F, — тень под кроной или навесом: S, средний свет, что там есть на самом деле; ещё ниже — темнеет на 1 за блок.
// Раньше под листвой темнело сразу на 1 за блок, и через 15 блоков выходило чёрное: полосы на обрывах и пятна под ёлками с средней высоты (заметил пользователь 2026-12-29)
import { DARK } from '../core/world/light.ts';

/** виды блоков (lightGrid.ts, kinds): 1 — глухое, 2 — гасит свет; + 8 — гасит, но не жидкость (листва, лёд) */
export const SOFT = 8, /** темнее этого — уже глубина, а не тень */ DIM = 4;
const T = new Int16Array(4096), W = new Int16Array(4096), F = new Int16Array(4096), sum = new Uint16Array(4096), cnt = new Uint16Array(4096), up = new Uint16Array(4096), down = new Uint16Array(4096); // черновики — одни на все куски
/** столбцы куска who (места в слое 64×64) — в out подряд, по 4 байта: T и S (r + 256·(g & 3), g >> 2), вода над дном (b), глубина тени T − F (a). light: undefined у слоя — открытое небо; lit false — света куска ещё нет */
export function profile(top: number, min: number, blocks: (y: number) => ArrayLike<number> | undefined, light: (y: number) => ArrayLike<number> | undefined, lit: boolean, K: Uint8Array, out: Uint8Array, who: ArrayLike<number>) {
  const n = who.length; for (const a of [T, W, F, sum, cnt]) a.fill(0, 0, n); let open = n, shut = 0; for (let i = 0; i < n; i++) up[i] = i;
  // up — столбцы, где ещё небо, под ними down — уже накрытые: каждый слой смотрит только своих, а не все 4096 дважды
  for (let y = top, h = top - min + 1; y >= min; y--, h--) { const l = blocks(y), under = shut; let any = false, news = false;
    if (l && open) { let m = 0; for (let j = 0; j < open; j++) { const i = up[j], k = K[l[who[i]]]; if ((k & 3) === 1 || k & SOFT) { T[i] = F[i] = h; down[shut++] = i; news = true; } else { if (k & 2 && !W[i]) W[i] = h; up[m++] = i; } } open = m; }
    if (lit && under) { const L = light(y); if (!L) for (let j = 0; j < under; j++) { const i = down[j]; if (l && (K[l[who[i]]] & 3) === 1) continue; F[i] = h - 1; sum[i] += 15; cnt[i]++; any = true; }
      else if (L !== DARK) for (let j = 0; j < under; j++) { const i = down[j], w = who[i], s = L[w] >> 4; if (s < DIM || l && (K[l[w]] & 3) === 1) continue; F[i] = h - 1; sum[i] += s; cnt[i]++; any = true; } }
    if (!open && !any && !news) break; }
  for (let i = 0, o = 0; i < n; i++, o += 4) { const t = T[i], b = Math.min(255, Math.max(0, W[i] - t)), s = cnt[i] ? Math.round(sum[i] / cnt[i]) : Math.max(0, 15 - b); out[o] = t & 255; out[o + 1] = t >> 8 | s << 2; out[o + 2] = b; out[o + 3] = cnt[i] ? Math.min(255, t - F[i]) : 0; }
}
/** места столбцов клеток 16×16 по маске */
export function cellsOf(mask: number) { const l: number[] = []; for (let q = 0; q < 16; q++) if (mask >> q & 1) for (let j = 0; j < 256; j++) l.push(((q >> 2) * 16 + (j >> 4)) * 64 + (q & 3) * 16 + (j & 15)); return l; }
/** то же, что шейдер (lit.ts, LIGHT): свет неба 0…15 на высоте h (клетка, от дна мира) */
export function guess(out: Uint8Array, o: number, h: number) { const g = out[o + 1], t = out[o] + (g & 3) * 256; return h >= t ? Math.max(0, 15 - Math.max(0, t + out[o + 2] - h)) : Math.max(0, (g >> 2) - Math.max(0, t - out[o + 3] - h)); }
