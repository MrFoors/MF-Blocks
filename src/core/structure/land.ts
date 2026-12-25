// Земля под постройкой. В игре структуры ставятся на голую землю (деревья появляются позже), а где нужно, земля подгоняется ещё до
// них (Beardifier). У нас всё уже стоит, поэтому своё: деревья и трава землёй не считаются, а «ровнять» — подсыпать и срезать вокруг.
// На ровной земле не меняется ничего, и постройка выходит ровно как в игре.
import type { World } from '../world/world.ts';
import { info } from '../world/game.ts';
import { BIOMES } from '../world/biomes.ts';
import { wet, type Box, type Land } from './site.ts';

const PLANT = /_(log|wood|leaves|stem|hyphae|sapling|roots)\b|^minecraft:(vine|bamboo|cactus|sugar_cane|bee_nest|cocoa|mushroom_stem|(red|brown)_mushroom_block|shroomlight)\b/;
/** земля: не растение, не листва, не трава без формы; вода — земля (на ней стоит хижина) */
const earthy = (s: string | undefined) => !!s && (wet(s) || !PLANT.test(s) && !!info(s)?.collision.length);

/** мир редактора, сдвинутый так, что постройка оказывается в своих координатах; y — те же, дно — 0 */
export function landOf(w: World, ox: number, oz: number): Land {
  const tops = new Map<string, number>();
  return { min: 0, empty: 0, cold: (x, y, z) => (BIOMES.get(w.biomeAt(x + ox, y, z + oz))?.t ?? 1) < .15, at: (x, y, z) => w.at(x + ox, y, z + oz), top: (x, z) => {
    const k = x + ',' + z; let t = tops.get(k); if (t !== undefined) return t;
    for (t = w.top(x + ox, z + oz); t >= 0 && !earthy(w.at(x + ox, t, z + oz)); t--); tops.set(k, t); return t; } };
}

/** как далеко от постройки земля сходит на нет: уступ в блок на каждый шаг */
const SLOPE = 5;
/** обрыв выше или глубже — не трогаем: срезать гору или засыпать ущелье ради домика не нужно */
const CLIFF = 16;
/** подровнять под коробки foot так, чтобы верхний блок земли был на y; возвращает клетки и землю после этого */
export function level(l: Land, foot: Box[], y: number, high: (x: number, z: number) => number): { cells: Map<string, string | null>, land: Land } {
  const cells = new Map<string, string | null>(), tops = new Map<string, number>(), set = (x: number, h: number, z: number, s: string | null) => cells.set(x + ',' + h + ',' + z, s);
  const b = foot.reduce((a, f) => [Math.min(a[0], f[0]), Math.min(a[1], f[2]), Math.max(a[2], f[3]), Math.max(a[3], f[5])], [1 / 0, 1 / 0, -1 / 0, -1 / 0]);
  for (let x = b[0] - SLOPE; x <= b[2] + SLOPE; x++) for (let z = b[1] - SLOPE; z <= b[3] + SLOPE; z++) {
    const d = Math.min(...foot.map(f => Math.max(f[0] - x, x - f[3], f[2] - z, z - f[5], 0))); if (d > SLOPE) continue;
    const g = l.top(x, z), top = l.at(x, g, z); if (!top || wet(top) || Math.abs(g - y) > CLIFF) continue; // пустое место и вода — как есть: хижина стоит на столбах
    const t = Math.max(0, Math.min(y + d, Math.max(y - d, g))), under = l.at(x, g - 1, z) ?? top;
    if (t < g || !d) for (let h = t + 1, e = high(x, z); h <= e; h++) if (l.at(x, h, z)) set(x, h, z, null); // срезать; на самом месте — и деревья
    if (t < g) set(x, t, z, top); else for (let h = g; h < t; h++) set(x, h, z, under);
    if (t > g) set(x, t, z, top);
    if (t !== g) tops.set(x + ',' + z, t);
  }
  return { cells, land: { ...l, top: (x, z) => tops.get(x + ',' + z) ?? l.top(x, z), at: (x, h, z) => { const v = cells.get(x + ',' + h + ',' + z); return v === undefined ? l.at(x, h, z) : v ?? undefined; } } };
}
