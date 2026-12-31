// Правки поверх созданного куска: бесконечный мир хранит не куски целиком, а только клетки, что стали другими
import type { Dump } from './world.ts';

/** клетка куска одним числом: высота и место в слое */
export const spot = (y: number, i: number) => (y + 2048) * 4096 + i;
/** cells — [клетка, номер в states, …]. Возвращает кусок с правками; нетронутые слои — те же массивы */
export function mend(pal: string[], data: Dump['c'][number], states: string[], cells: ArrayLike<number>): { pal: string[], data: Dump['c'][number] } {
  if (!cells.length) return { pal, data }; const p = [...pal], num = new Map(p.map((s, i) => [s, i])), id = states.map(s => { let n = num.get(s); if (n === undefined) num.set(s, n = p.push(s) - 1); return n; }), by = new Map<number, number[]>();
  for (let j = 0; j < cells.length; j += 2) { const y = Math.floor(cells[j] / 4096) - 2048; let l = by.get(y); if (!l) by.set(y, l = []); l.push(cells[j] % 4096, id[cells[j + 1]]); }
  const layers = new Map<number, ArrayLike<number>>(data[2] as unknown as [number, ArrayLike<number>][]);
  for (const [y, l] of by) { const full = FULL, r = layers.get(y); if (!r) full.fill(0); else { let i = 0; for (let j = 0; j < r.length; j += 2) { const v = r[j + 1], e = i + r[j]; if (e - i < 32) for (; i < e; i++) full[i] = v; else full.fill(v, i, i = e); } full.fill(0, i); } for (let j = 0; j < l.length; j += 2) full[l[j]] = l[j + 1]; layers.set(y, runs(full)); }
  return { pal: p, data: [data[0], data[1], [...layers]] as unknown as Dump['c'][number] };
}
/** черновик: слой целиком — раньше новый на каждый правленый слой */ const FULL = new Uint16Array(4096);
/** слой 64×64 → [сколько подряд, номер, …] */
export function runs(l: Uint16Array): Uint16Array { if (l.length * 2 > RUNS.length) RUNS = new Uint16Array(l.length * 2); let n = 0; for (let i = 0; i < l.length;) { const v = l[i]; let j = i + 1; while (j < l.length && l[j] === v) j++; RUNS[n++] = j - i; RUNS[n++] = v; i = j; } return RUNS.slice(0, n); }
let RUNS = new Uint16Array(8192);
