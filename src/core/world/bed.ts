// Кровать и якорь возрождения (AbstractBedBlock, BedBlock, StrawBedBlock, RespawnAnchorBlock): правила места и где встать рядом (DismountHelper). Без браузера;
// кто лежит и как идёт ночь — ../player/sleep.ts
import { boxesNear, f32, type Get } from '../entity/base.ts';
import { atan2 } from '../entity/ai/angles.ts';
import { mcos, msin } from '../mth.ts';
import { info } from './game.ts';

export const SIDE: Record<string, [number, number]> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };
export const isBed = (s: string | null | undefined): s is string => /^minecraft:\w+_bed\[/.test(s ?? ''), isStraw = (s: string) => s.startsWith('minecraft:straw_bed'), isAnchor = (s: string | null | undefined): s is string => /^minecraft:respawn_anchor\b/.test(s ?? '');
const same = (a: string, b: string | null | undefined) => !!b && a.replace(/\[.*/, '') === b.replace(/\[.*/, '');
export const headed = (s: string) => /part=head/.test(s), sideOf = (s: string) => /facing=(\w+)/.exec(s)![1], charges = (s: string) => +(/charges=(\d)/.exec(s)?.[1] ?? 0);
/** клетка второй половины */
export const mateOf = (s: string, [x, y, z]: number[]) => { const [a, b] = SIDE[sideOf(s)], k = headed(s) ? -1 : 1; return [x + a * k, y, z + b * k]; };
/** изголовье целой кровати; null — половины нет */
export function headAt(get: Get, c: number[]): number[] | null { const s = get(c[0], c[1], c[2]); if (!isBed(s)) return null; const m = mateOf(s, c), o = get(m[0], m[1], m[2]); return same(s, o) && headed(o!) !== headed(s) ? headed(s) ? c : m : null; }
/** верх формы, на которой лежат (getSleepHeight): у соломенной — изножье, без подушки */
export function lieAt(get: Get, c: number[]): number[] | null {
  let s = get(c[0], c[1], c[2]); if (!isBed(s)) return null; if (isStraw(s) && headed(s)) { const m = mateOf(s, c), o = get(m[0], m[1], m[2]); if (!same(s, o) || headed(o!)) return null; s = o!; }
  return [c[0] + .5, c[1] + Math.max(...info(s)!.outline.map(q => q[4])) + .5 + .125, c[2] + .5];
}
// ponytail: Незер и Край — по биому, как у хоглина: измерений нет
export const NETHER = /^(minecraft:)?(nether_wastes|crimson_forest|warped_forest|soul_sand_valley|basalt_deltas)$/, END = /^(minecraft:)?(the_end|small_end_islands|end_midlands|end_highlands|end_barrens)$/;

/** isBlockDangerous: горит (огнестойким не страшно) и колет, морозит */
export const burns = (s: string) => /^minecraft:(fire|soul_fire|lava|magma_block|lava_cauldron)\b|campfire\[.*lit=true/.test(s), sour = (s: string) => /^minecraft:(wither_rose|sweet_berry_bush|cactus|powder_snow)\b/.test(s);
const HOT = { test: (s: string) => burns(s) || sour(s) }, CLIMB = /^minecraft:(ladder|vine|scaffolding|weeping_vines(_plant)?|twisting_vines(_plant)?|cave_vines(_plant)?)\b|trapdoor\[.*open=true/;
/** DismountHelper.findSafeDismountLocation: куда встать в клетке; null — нельзя */
function spot(get: Get, min: number, [x, y, z]: number[], wide: number, tall: number, safe: boolean): number[] | null {
  const s = get(x, y, z), b = y - 1 < min ? undefined : get(x, y - 1, z); if (safe && HOT.test(s ?? '')) return null;
  const top = (q: string | undefined) => q && !CLIMB.test(q) ? Math.max(-Infinity, ...info(q)?.collision.map(v => v[4] + .5) ?? []) : -Infinity;
  let h = top(s); if (h === -Infinity) { h = (y - 1 < min ? 1 : top(b)) - 1; if (!(h >= 0)) return null; } if (!(h < 1) || safe && h <= 0 && HOT.test(b ?? '')) return null;
  const q = [x + .5 - wide, y + h, z + .5 - wide, x + .5 + wide, y + h + tall, z + .5 + wide];
  if (boxesNear(get, min, q, [0, 0, 0]).some(v => v[0] < q[3] - 1e-7 && v[3] > q[0] + 1e-7 && v[1] < q[4] - 1e-7 && v[4] > q[1] + 1e-7 && v[2] < q[5] - 1e-7 && v[5] > q[2] + 1e-7)) return null;
  return [s, get(x, y + 1, z)].some(v => /^minecraft:end_(portal|gateway)$/.test(v ?? '')) ? null : [x + .5, y + h, z + .5];
}
type Size = { wide: number, tall: number };
/** AbstractBedBlock.findStandUpPosition: сбоку, у ног, с другой стороны, у головы, на самой кровати; сначала — где безопасно. c — изголовье; на двухъярусной — ещё и этажом ниже */
export function standUp(get: Get, min: number, c: number[], side: string, yaw: number, { wide, tall }: Size): number[] | null {
  const f = SIDE[side], right = [-f[1], f[0]], a = f32(yaw * f32(Math.PI / 180)), d = f32(f32(right[0] * -msin(a)) + f32(right[1] * mcos(a))) > 0 ? [-right[0], -right[1]] : right;
  const AROUND = [[1, 0], [1, -1], [1, -2], [0, -2], [-1, -2], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1]], OVER = [[0, 0], [0, -1]];
  const find = (l: number[][], y: number, safe: boolean) => { for (const [p, q] of l) { const r = spot(get, min, [c[0] + d[0] * p + f[0] * q, y, c[2] + d[1] * p + f[1] * q], wide, tall, safe); if (r) return r; } return null; };
  if (!isBed(get(c[0], c[1] - 1, c[2]))) return find([...AROUND, ...OVER], c[1], true) ?? find([...AROUND, ...OVER], c[1], false);
  for (const safe of [true, false]) { const r = find(AROUND, c[1], safe) ?? find(AROUND, c[1] - 1, safe) ?? find(OVER, c[1], safe); if (r) return r; } return null;
}
/** RespawnAnchorBlock.findStandUpPosition */
export function beside(get: Get, min: number, [x, y, z]: number[], { wide, tall }: Size): number[] | null {
  const R = [[0, -1], [-1, 0], [0, 1], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]], l = [...[0, -1, 1].flatMap(h => R.map(([a, b]) => [x + a, y + h, z + b])), [x, y + 1, z]];
  for (const safe of [true, false]) for (const c of l) { const r = spot(get, min, c, wide, tall, safe); if (r) return r; } return null;
}
const wrap = (a: number) => { a %= 360; if (a >= 180) a -= 360; if (a < -180) a += 360; return f32(a); };
/** лицом к кровати или якорю */
export function facing(p: number[], c: number[]) { const X = c[0] + .5 - p[0], Y = c[1] - p[1], Z = c[2] + .5 - p[2], l = Math.sqrt(X * X + Y * Y + Z * Z), k = l < f32(1e-5) ? 0 : 1 / l; return wrap(atan2(Z * k, X * k) * 180 / f32(Math.PI) - 90); }
