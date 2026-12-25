// Закопанный клад (BuriedTreasurePieces): один сундук в середине чанка — на первом сверху песчанике или камне, прикрыт со всех сторон.
import type { GameRandom } from '../random.ts';
import { putChest, type Piece } from './piece.ts';
import { state, type Box, type Site } from './site.ts';

const FIRM = /^minecraft:(sandstone|stone|andesite|granite|diorite)$/, loose = (s: string | undefined) => !s || /^minecraft:(water|lava)\b/.test(s);
const SIDES: [number, number, number][] = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];

export class BuriedTreasure implements Piece {
  box: Box;
  constructor(x: number, z: number) { this.box = [x + 9, 90, z + 9, x + 9, 90, z + 9]; }
  place(w: Site, rnd: GameRandom, c: Box) {
    const [x, , z] = this.box;
    for (let y = w.height(x, z, 'floor'); y >= w.land.min; y--) {
      const under = w.get(x, y - 1, z); if (!under || !FIRM.test(under)) continue;
      const here = w.get(x, y, z), cover = loose(here) ? state('sand') : here!;
      for (const [dx, dy, dz] of SIDES) { const p = [x + dx, y + dy, z + dz] as const; if (loose(w.get(...p))) w.set(...p, dy !== 1 && loose(w.get(p[0], p[1] - 1, p[2])) ? under : cover); }
      this.box = [x, y, z, x, y, z]; putChest(w, rnd, c, [x, y, z], 'chests/buried_treasure'); return;
    }
  }
}
