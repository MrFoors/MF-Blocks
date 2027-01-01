// Город Края (EndCityPieces): башни, мосты и корабль из шаблонов. Ветка, которая задела чужую, выбрасывается целиком, но случайное на неё уже потрачено.
import type { GameRandom } from '../random.ts';
import { type Piece } from './piece.ts';
import type { Box, Land, Site } from './site.ts';
import { boxOf, spin, stamp, type Template } from './template.ts';

type Pos = [number, number, number]; type Parts = City[]; type Grow = (depth: number, from: City, at: Pos, out: Parts) => boolean;
const ZERO: Pos = [0, 0, 0], file = (n: string) => 'end_city/' + n, LOOT = 'chests/end_city_treasure';
export const CITY = ['base_floor', 'base_roof', 'second_floor_1', 'second_floor_2', 'second_roof', 'third_floor_1', 'third_floor_2', 'third_roof', 'tower_base', 'tower_piece', 'tower_top', 'fat_tower_base', 'fat_tower_middle', 'fat_tower_top', 'bridge_end', 'bridge_piece', 'bridge_steep_stairs', 'bridge_gentle_stairs', 'ship'].map(file), CITY_LOOT = [LOOT];
/** лицом на юг до поворота */ const FACING = ['south', 'west', 'north', 'east'], OUT: Record<string, [number, number]> = { south: [0, 1], west: [-1, 0], north: [0, -1], east: [1, 0] };

export class City implements Piece {
  readonly box: Box; readonly at: Pos; readonly r: number; private t: Template; private air: boolean; /** чья это ветка (genDepth) */ tag = 0;
  constructor(t: Template, at: Pos, r: number, air: boolean) { this.t = t; this.at = at; this.r = r; this.air = air; this.box = boxOf(t, at, r, ZERO); }
  place(w: Site, rnd: GameRandom, c: Box) {
    for (const { p: [x, y, z], what } of stamp(w, this.t, this.at, this.r, ZERO, c, rnd, { air: this.air })) { const under = [x, y - 1, z].join();
      if (what.startsWith('Chest')) { if (w.data.has(under)) w.data.set(under, { ...w.data.get(under)!, LootTable: LOOT, LootTableSeed: String(rnd.long()) }); }
      else if (what.startsWith('Sentry')) w.mobs.push({ type: 'shulker', x: x + .5, y, z: z + .5, yaw: 0 });
      else if (what.startsWith('Elytra')) { const facing = FACING[this.r], [a, b] = OUT[facing]; w.mobs.push({ type: 'item_frame', x: x + .5 - a * .46875, y: y + .5, z: z + .5 - b * .46875, yaw: 0, frame: { pos: [x, y, z], facing, item: 'elytra' } }); } }
  }
}
/** мосты от башни: поворот и место */ const BRIDGES: [number, Pos][] = [[0, [1, -1, 0]], [1, [6, -1, 1]], [3, [0, -1, 5]], [2, [5, -1, 6]]], FAT: [number, Pos][] = [[0, [4, -1, 0]], [1, [12, -1, 4]], [3, [0, -1, 8]], [2, [8, -1, 12]]];
const hits = (a: Box, b: Box) => a[3] >= b[0] && a[0] <= b[3] && a[5] >= b[2] && a[2] <= b[5] && a[4] >= b[1] && a[1] <= b[4];

/** стоит на самом низком из четырёх углов пяти блоков; ниже 60 — города нет */
export function endCity(rnd: GameRandom, cx: number, cz: number, t: Record<string, Template>, _seed: bigint, land?: Land): Piece[] {
  const x = cx + 7, z = cz + 7, turn = rnd.int(4), dx = turn === 1 || turn === 2 ? -5 : 5, dz = turn === 2 || turn === 3 ? -5 : 5, y = land ? Math.min(land.top(x, z), land.top(x, z + dz), land.top(x + dx, z), land.top(x + dx, z + dz)) : 60; if (land?.sea !== undefined && y < 60) return [];
  const add = (out: Parts, from: City, by: Pos, name: string, r: number, air = true) => { const q = spin(by, from.r, ZERO), p = new City(t[file(name)], [from.at[0] + q[0], from.at[1] + q[1], from.at[2] + q[2]], r, air); out.push(p); return p; };
  let tags = 0, ship = false;
  const branch = (grow: Grow, depth: number, from: City, at: Pos, all: Parts) => {
    if (depth > 8) return false; const out: Parts = []; if (!grow(depth, from, at, out)) return false; rnd.bool(); const tag = ++tags; // само число неважно, лишь бы у веток разное
    for (const p of out) { p.tag = tag; const hit = all.find(q => hits(q.box, p.box)); if (hit && hit.tag !== from.tag) return false; } all.push(...out); return true;
  };
  const bridges = (l: typeof FAT, from: City, r: number, depth: number, out: Parts) => { for (const [a, by] of l) if (rnd.bool()) branch(bridge, depth + 1, add(out, from, by, 'bridge_end', r + a & 3), ZERO, out); };
  const house: Grow = (depth, from, at, out) => {
    const { r } = from; let p = add(out, from, at, 'base_floor', r); const n = rnd.int(3); if (!n) { add(out, p, [-1, 4, -1], 'base_roof', r); return true; }
    p = add(out, p, [-1, 0, -1], 'second_floor_2', r, false); if (n === 1) p = add(out, p, [-1, 8, -1], 'second_roof', r, false); else p = add(out, add(out, p, [-1, 4, -1], 'third_floor_2', r, false), [-1, 8, -1], 'third_roof', r); branch(tower, depth + 1, p, ZERO, out); return true;
  };
  const tower: Grow = (depth, from, _at, out) => {
    const { r } = from, a = rnd.int(2), b = rnd.int(2); let p = add(out, add(out, from, [3 + a, -3, 3 + b], 'tower_base', r), [0, 7, 0], 'tower_piece', r), gate = rnd.int(3) ? null : p;
    for (let i = 0, n = 1 + rnd.int(3); i < n; i++) { p = add(out, p, [0, 4, 0], 'tower_piece', r); if (i < n - 1 && rnd.bool()) gate = p; }
    if (gate) bridges(BRIDGES, gate, r, depth, out); else if (depth !== 7) return branch(fat, depth + 1, p, ZERO, out); add(out, p, [-1, 4, -1], 'tower_top', r); return true;
  };
  const bridge: Grow = (depth, from, _at, out) => {
    const { r } = from, n = rnd.int(4) + 1; let p = add(out, from, [0, 0, -4], 'bridge_piece', r), up = 0; p.tag = -1;
    for (let i = 0; i < n; i++) if (rnd.bool()) { p = add(out, p, [0, up, -4], 'bridge_piece', r); up = 0; } else { p = rnd.bool() ? add(out, p, [0, up, -4], 'bridge_steep_stairs', r) : add(out, p, [0, up, -8], 'bridge_gentle_stairs', r); up = 4; }
    if (!ship && rnd.int(10 - depth) === 0) { const a = rnd.int(8), b = rnd.int(10); add(out, p, [-8 + a, up, -70 + b], 'ship', r); ship = true; } else if (!branch(house, depth + 1, p, [-3, up + 1, -11], out)) return false;
    add(out, p, [4, up, 0], 'bridge_end', r + 2 & 3).tag = -1; return true;
  };
  const fat: Grow = (depth, from, _at, out) => {
    const { r } = from; let p = add(out, add(out, from, [-3, 4, -3], 'fat_tower_base', r), [0, 4, 0], 'fat_tower_middle', r);
    for (let i = 0; i < 2 && rnd.int(3); i++) { p = add(out, p, [0, 8, 0], 'fat_tower_middle', r); bridges(FAT, p, r, depth, out); } add(out, p, [-2, 8, -2], 'fat_tower_top', r); return true;
  };
  const all: Parts = [new City(t[file('base_floor')], [x, y, z], turn, true)]; let p = add(all, all[0], [-1, 0, -1], 'second_floor_1', turn, false); p = add(all, p, [-1, 4, -1], 'third_floor_1', turn, false); p = add(all, p, [-1, 8, -1], 'third_roof', turn); branch(tower, 1, p, ZERO, all); return all;
}
