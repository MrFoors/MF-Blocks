// Капельник капает и растёт (PointedDripstoneBlock.maybeTransferFluid, SpeleothemBlock.growStalactiteOrStalagmiteIfPossible)
import { waits } from './cauldron.ts';
import { collisionOf } from './collision.ts';
import { fluidOf } from './fluid.ts';
import { spikeHolds } from './support.ts';

type Get = (x: number, y: number, z: number) => string | null | undefined;
type Pos = [number, number, number];
const HANG = /^minecraft:pointed_dripstone\[.*vertical_direction=down/, STONE = /^minecraft:pointed_dripstone\b/, UP = /vertical_direction=up/, air = (s: string | null | undefined) => !s || /^minecraft:(cave_|void_)?air$/.test(s);
const tip = (s: string | null | undefined, merged = false) => !!s && STONE.test(s) && (/thickness=tip[,\]]/.test(s) || merged && s.includes('thickness=tip_merge'));
/** висит кончиком и не в воде (isFreeHangingStalactite) */
export const hangs = (s: string | null | undefined) => !!s && HANG.test(s) && tip(s) && !s.includes('waterlogged=true');
const spikeOf = (dir: string, thickness: string, wet: boolean) => `minecraft:pointed_dripstone[thickness=${thickness},vertical_direction=${dir},waterlogged=${wet}]`;
/** findBlockVertical: вверх или вниз до 10 клеток */
function seek(get: Get, [x, y, z]: Pos, d: number, via: (s: string | null | undefined) => boolean, to: (s: string | null | undefined) => boolean, max = 11): Pos | null { for (let i = 1; i < max; i++) { const s = get(x, y + d * i, z); if (to(s)) return [x, y + d * i, z]; if (!via(s)) return null; } return null; }
/** сквозь блок пролетит капля (canDripThrough): середина 4×4 свободна, жидкости нет */
const through = (s: string | null | undefined) => air(s) || !fluidOf(s!) && !collisionOf(s!)?.some(b => b[0] < .125 && b[3] > -.125 && b[2] < .125 && b[5] > -.125);
const isTop = (get: Get, [x, y, z]: Pos) => HANG.test(get(x, y, z) ?? '') && !STONE.test(get(x, y + 1, z) ?? '');
/** что над блоком, за который держится сосулька (getFluidAboveStalactite): вода, лава или грязь — из неё сочится вода */
export function above(get: Get, p: Pos): { at: Pos, fluid: string | null, mud: boolean } | null {
  if (!HANG.test(get(...p) ?? '')) return null; const root = seek(get, p, 1, s => HANG.test(s ?? ''), s => !STONE.test(s ?? '')); if (!root) return null; const at: Pos = [root[0], root[1] + 1, root[2]], s = get(...at), mud = s === 'minecraft:mud'; return { at, mud, fluid: mud ? 'water' : s ? fluidOf(s)?.t ?? null : null };
}
/** нашлась ли сосулька над котлом и что с неё капает */
export function dripsInto(get: Get, p: Pos) { const t = seek(get, p, 1, through, hangs); return t && above(get, t)?.fluid || null; }
export const WATER_DRIP = .17578125, LAVA_DRIP = .05859375, GROW = Math.fround(.011377778);
/** случайный тик: v — выпавшее число. Котёл под кончиком наполнится через delay тиков, грязь станет глиной */
export function drip(get: Get, p: Pos, v: number): { clay: Pos } | { pot: Pos, delay: number } | null {
  if (v > WATER_DRIP || !isTop(get, p)) return null; const a = above(get, p); if (!a?.fluid || v >= (a.fluid === 'water' ? WATER_DRIP : LAVA_DRIP)) return null;
  const end = tip(get(...p)) ? p : seek(get, p, -1, s => HANG.test(s ?? ''), s => tip(s)); if (!end) return null; if (a.mud) return { clay: a.at };
  const pot = seek(get, end, -1, through, s => waits(s ?? undefined, a.fluid!)); return pot && { pot, delay: 50 + end[1] - pot[1] };
}
/** рост: сверху блок капельника, над ним источник воды; down — сама сосулька, иначе — сталагмит под ней. Что куда поставить */
export function grown(get: Get, p: Pos, down: boolean, /** дно мира */ min = 0): [...Pos, string][] {
  const [x, y, z] = p, over = get(x, y + 2, z), f = over ? fluidOf(over) : null; if (!isTop(get, p) || get(x, y + 1, z) !== 'minecraft:dripstone_block' || f?.t !== 'water' || !f.src) return [];
  const end = tip(get(...p)) ? p : seek(get, p, -1, s => HANG.test(s ?? ''), s => tip(s), MAX); if (!end || !hangs(get(...end)) || !free(get, end, -1)) return [];
  if (down) return grow(get, end, -1);
  for (let i = 1; i <= 10; i++) { const h = end[1] - i, s = get(x, h, z), q: Pos = [x, h, z]; if (s && fluidOf(s)) return []; if (s && UP.test(s) && tip(s) && free(get, q, 1)) return grow(get, q, 1);
    if (spikeHolds('pointed_dripstone', 'up', (a, b, c) => get(x + a, h + b, z + c) ?? undefined, h - min) && fluidOf(get(x, h - 1, z) ?? '')?.t !== 'water') return grow(get, [x, h - 1, z], 1); if (!through(s)) return []; }
  return [];
}
const MAX = 7;
/** перед кончиком пусто или встречный кончик (canTipGrow) */
const free = (get: Get, [x, y, z]: Pos, d: number) => { const s = get(x, y + d, z); return air(s) || tip(s) && UP.test(s!) === d < 0 && !fluidOf(s!); };
function grow(get: Get, [x, y, z]: Pos, d: number): [...Pos, string][] {
  const to = y + d, s = get(x, to, z), dir = d < 0 ? 'down' : 'up', wet = (h: number) => fluidOf(get(x, h, z) ?? '')?.t === 'water';
  if (tip(s) && UP.test(s!) === d < 0) { const hi = d < 0 ? to + 1 : to, lo = hi - 1; return [[x, hi, z, spikeOf('down', 'tip_merge', wet(hi))], [x, lo, z, spikeOf('up', 'tip_merge', wet(lo))]]; } // срослись
  return air(s) || /^minecraft:water\b/.test(s!) ? [[x, to, z, spikeOf(dir, 'tip', wet(to))]] : [];
}
