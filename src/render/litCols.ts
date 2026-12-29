// Свет за окном точного света (lightGrid.ts) — по столбцам: что видеокарта знает о земле дальше 47 блоков вверх или вниз от середины окна. Без three.js — для проверки.
// Столбец сверху вниз: открытое небо; T — где оно кончается (глухое, листва); ниже, до F, — тень под кроной или навесом: S, средний свет, что там есть на самом деле; ещё ниже — темнеет на 1 за блок.
// Раньше под листвой темнело сразу на 1 за блок, и через 15 блоков выходило чёрное: полосы на обрывах и пятна под ёлками с средней высоты (заметил пользователь 2026-12-29)
/** виды блоков (lightGrid.ts, kinds): 1 — глухое, 2 — гасит свет; + 8 — гасит, но не жидкость (листва, лёд) */
export const SOFT = 8, /** темнее этого — уже глубина, а не тень */ DIM = 4;
/** столбцы куска с from до to — в out по 4 байта: T и S (r + 256·(g & 3), g >> 2), вода над дном (b), глубина тени T − F (a). light: undefined у слоя — открытое небо; dark — весь слой тёмный; lit false — света куска ещё нет */
export function profile(top: number, min: number, blocks: (y: number) => ArrayLike<number> | undefined, light: (y: number) => ArrayLike<number> | undefined, lit: boolean, K: Uint8Array, out: Uint8Array, from = 0, to = 4096) {
  const n = to - from, T = new Int16Array(n), W = new Int16Array(n), F = new Int16Array(n), sum = new Uint16Array(n), cnt = new Uint16Array(n); let open = n;
  for (let y = top, h = top - min + 1; y >= min; y--, h--) { const l = blocks(y), L = lit ? light(y) : undefined; let any = false;
    if (l && open) for (let i = 0; i < n; i++) { if (T[i]) continue; const k = K[l[i + from]]; if ((k & 3) === 1 || k & SOFT) { T[i] = F[i] = h; open--; } else if (k & 2 && !W[i]) W[i] = h; }
    if (lit) for (let i = 0; i < n; i++) { if (!T[i] || T[i] === h) continue; const s = L ? L[i + from] >> 4 : 15; if (s < DIM) continue; if (l && (K[l[i + from]] & 3) === 1) continue; F[i] = h - 1; sum[i] += s; cnt[i]++; any = true; }
    if (!open && !any && T.every(t => t !== h)) break; }
  for (let i = 0, o = 0; i < n; i++, o += 4) { const t = T[i], b = Math.min(255, Math.max(0, W[i] - t)), s = cnt[i] ? Math.round(sum[i] / cnt[i]) : Math.max(0, 15 - b); out[o] = t & 255; out[o + 1] = t >> 8 | s << 2; out[o + 2] = b; out[o + 3] = cnt[i] ? Math.min(255, t - F[i]) : 0; }
}
/** то же, что шейдер (lit.ts, LIGHT): свет неба 0…15 на высоте h (клетка, от дна мира) */
export function guess(out: Uint8Array, o: number, h: number) { const g = out[o + 1], t = out[o] + (g & 3) * 256; return h >= t ? Math.max(0, 15 - Math.max(0, t + out[o + 2] - h)) : Math.max(0, (g >> 2) - Math.max(0, t - out[o + 3] - h)); }
