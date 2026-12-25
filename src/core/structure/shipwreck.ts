// Затонувший корабль (ShipwreckPieces): один шаблон из двадцати (на берегу — из одиннадцати), порода дерева — палитрой. Высоту даёт
// дно моря: в среднем под кораблём; на берегу — самое низкое место, и корабль наполовину в песке.
import type { GameRandom } from '../random.ts';
import type { Piece } from './piece.ts';
import type { Box, Site } from './site.ts';
import { boxOf, stamp, type Template } from './template.ts';

type Pos = [number, number, number];
const PIVOT: Pos = [4, 0, 15], BASE = 90;
const SIDEWAYS = ['sideways_full', 'sideways_fronthalf', 'sideways_backhalf'], UP = ['rightsideup_full', 'rightsideup_fronthalf', 'rightsideup_backhalf'], DOWN = ['upsidedown_full', 'upsidedown_fronthalf', 'upsidedown_backhalf'];
const old = (l: string[]) => l.map(n => n + '_degraded'), path = (l: string[]) => l.map(n => 'shipwreck/' + n);
export const SHIPS = path(['with_mast', ...DOWN, ...SIDEWAYS, ...UP, 'with_mast_degraded', ...old(DOWN), ...old(SIDEWAYS), ...old(UP)]);
export const BEACHED = path(['with_mast', ...SIDEWAYS, ...UP, 'with_mast_degraded', ...old(UP)]);
export const SHIP_LOOT = ['chests/shipwreck_map', 'chests/shipwreck_treasure', 'chests/shipwreck_supply'];
const CHESTS: Record<string, string> = { map_chest: SHIP_LOOT[0], treasure_chest: SHIP_LOOT[1], supply_chest: SHIP_LOOT[2] };

export class Ship implements Piece {
  box: Box; private t: Template; private at: Pos; private r: number; private beached: boolean; private found = false;
  constructor(t: Template, at: Pos, r: number, beached: boolean) { this.t = t; this.at = at; this.r = r; this.beached = beached; this.box = boxOf(t, at, r, PIVOT); }
  place(w: Site, rnd: GameRandom, c: Box) {
    if (!this.found) { // один раз, в первом чанке; игра смотрит землю под неповёрнутым кораблём — и мы так же
      this.found = true; const [sx, sy, sz] = this.t.size, [x, , z] = this.at; let sum = 0, low = Infinity;
      for (let a = 0; a < sx; a++) for (let b = 0; b < sz; b++) { const h = w.height(x + a, z + b, this.beached ? 'ground' : 'floor'); sum += h; low = Math.min(low, h); }
      this.at = [x, this.beached ? low - (sy >> 1) - rnd.int(3) : Math.trunc(sum / (sx * sz)), z]; w.anchor(this.at[1]);
    }
    this.box = boxOf(this.t, this.at, this.r, PIVOT);
    for (const { p, what } of stamp(w, this.t, this.at, this.r, PIVOT, c, rnd, { air: false })) { // метка стоит над сундуком и говорит, что в нём
      const q = [p[0], p[1] - 1, p[2]].join(); if (CHESTS[what] && w.data.has(q)) w.data.set(q, { id: 'minecraft:chest', LootTable: CHESTS[what], LootTableSeed: String(rnd.long()) }); }
  }
}
export const ship = (beached: boolean) => (rnd: GameRandom, x: number, z: number, t: Record<string, Template>): Piece[] => {
  const r = rnd.int(4), l = beached ? BEACHED : SHIPS; return [new Ship(t[l[rnd.int(l.length)]], [x, BASE, z], r, beached)];
};
