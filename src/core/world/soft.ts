// Биом клетки в созданном мире: биомы хранятся клетками 4×4×4, а граница между ними у игры размыта (BiomeManager.getBiome) — по ней и цвет травы с водой, и лёд со снегом, и мобы.
// Почти везде вокруг один биом, и размывать нечего: это помнится у каждой клетки 4×4×4, чтобы не спрашивать восемь соседей на каждый блок
import { Zoom } from '../worldgen/zoom.ts';
import type { Area } from './world.ts';

const zooms = new Map<string, Zoom>(), zoomOf = (seed: string) => { let z = zooms.get(seed); if (!z) zooms.set(seed, z = new Zoom(BigInt(seed))); return z; };
/** у клетки 4×4×4: 0 — не знаем, 1 — вокруг тот же биом, 2 — рядом другой */ const known = new WeakMap<Area, Uint8Array>();
/** area — биомы куска по его номеру; min — низ мира */
export function softly(area: (cx: number, cz: number) => Area | undefined, min: () => number) {
  /** биом клетки сетки (координаты / 4); куска нет — undefined */
  const node = (x: number, y: number, z: number) => { const a = area(x >> 4, z >> 4); if (!a) return; const h = y - (min() >> 2), top = (a.ids.length >> 8) - 1; return a.names[a.ids[(h < 0 ? 0 : h > top ? top : h) << 8 | (z & 15) << 4 | x & 15]]; };
  /** есть ли у клетки сетки вокруг другой биом: тогда граница проходит где-то в ней */
  const mixed = (x: number, y: number, z: number) => {
    const a = area(x >> 4, z >> 4); if (!a?.seed) return false; let k = known.get(a); if (!k) known.set(a, k = new Uint8Array(a.ids.length)); const top = (k.length >> 8) - 1, h = Math.max(0, Math.min(top, y - (min() >> 2))), i = h << 8 | (z & 15) << 4 | x & 15; if (k[i]) return k[i] === 2;
    const own = a.names[a.ids[i]]; y = h + (min() >> 2); let whole = true; for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (let d = -1; d <= 1; d++) { const n = node(x + b, y + d, z + c); if (n === undefined) whole = false; else if (n !== own) { k[i] = 2; return true; } }
    if (whole) k[i] = 1; return false; // соседнего куска ещё нет — спросим в другой раз
  };
  // цвет складывается из 25 блоков, и один блок спрашивают до 25 раз: посчитанные помнятся в таблице, чужой блок в той же ячейке вытесняется
  const at3 = new Int32Array(24576).fill(0x7fffffff), saved: string[] = Array(8192).fill('');
  const blur = (x: number, y: number, z: number, own: string) => {
    const i = (x & 63) << 7 | (z & 63) << 1 | y & 1, o = i * 3; if (at3[o] === x && at3[o + 1] === y && at3[o + 2] === z) return saved[i]; let whole = true;
    const b = zoomOf(area(x >> 6, z >> 6)!.seed!).biome(x, y, z, (a, h, c) => node(a, h, c) ?? (whole = false, own)); if (whole) { at3[o] = x; at3[o + 1] = y; at3[o + 2] = z; saved[i] = b; } return b;
  };
  return { /** биом блока; undefined — куска нет */ at: (x: number, y: number, z: number) => { const own = node(x >> 2, y >> 2, z >> 2); return own !== undefined && mixed(x >> 2, y >> 2, z >> 2) ? blur(x, y, z, own) : own; },
    /** может ли биом меняться от блока к блоку внутри клетки 4×4×4, где этот блок */ mixed: (x: number, y: number, z: number) => mixed(x >> 2, y >> 2, z >> 2),
    /** то же для квадрата вокруг блока (r = 2 — 5×5) — из него складывается цвет */ near: (x: number, y: number, z: number, r = 2) => { const h = y >> 2, a = x - r >> 2, b = x + r >> 2, c = z - r >> 2, d = z + r >> 2; if (b - a > 1 || d - c > 1) { for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) if (mixed(i, h, j)) return true; return false; } return mixed(a, h, c) || a !== b && mixed(b, h, c) || c !== d && (mixed(a, h, d) || a !== b && mixed(b, h, d)); } };
}
export type Soft = ReturnType<typeof softly>;
