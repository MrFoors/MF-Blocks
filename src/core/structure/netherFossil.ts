// Окаменелость Незера (NetherFossilPieces): кости на полу пещеры, один шаблон из четырнадцати, рядом бывает высушенный гаст.
import { GameRandom } from '../random.ts';
import { info, sturdy } from '../world/game.ts';
import type { Piece } from './piece.ts';
import { legacyAt } from './random.ts';
import { state, type Box, type Land, type Site } from './site.ts';
import { boxOf, stamp, type Template } from './template.ts';
import { rotate } from './turn.ts';

type Pos = [number, number, number];
const ZERO: Pos = [0, 0, 0];
export const FOSSILS = Array.from({ length: 14 }, (_, i) => 'nether_fossils/fossil_' + (i + 1));

export class Fossil implements Piece {
  box: Box; private t: Template; readonly at: Pos; private r: number; private seed: bigint;
  constructor(t: Template, at: Pos, r: number, seed: bigint) { this.t = t; this.at = at; this.r = r; this.seed = seed; this.box = boxOf(t, at, r, ZERO); }
  place(w: Site, rnd: GameRandom, c: Box) {
    const b = this.box; w.anchor(b[1]); // первый же чанк ставит окаменелость целиком (коробка чанка расширяется до неё), следующие — ещё раз то же
    stamp(w, this.t, this.at, this.r, ZERO, [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.min(b[2], c[2]), Math.max(b[3], c[3]), Math.max(b[4], c[4]), Math.max(b[5], c[5])], rnd, { air: false });
    const mid = (i: number) => b[i] + (b[i + 3] - b[i] + 1 >> 1), g = legacyAt(new GameRandom(this.seed).long(), mid(0), w.ry(mid(1)), mid(2)); if (!(g.float() < .5)) return;
    const x = b[0] + g.int(b[3] - b[0] + 1), z = b[2] + g.int(b[5] - b[2] + 1); if (!w.get(x, b[1], z)) w.set(x, b[1], z, rotate(state('dried_ghast'), g.int(4)));
  }
}
/** пол пещеры ищется вниз от случайной высоты до моря лавы; в редакторе (моря нет) — верх земли там, куда нажали */
export function fossil(rnd: GameRandom, cx: number, cz: number, t: Record<string, Template>, seed: bigint, land?: Land): Piece[] {
  const x = cx + rnd.int(16), z = cz + rnd.int(16); let y = rnd.int(94) + 32;
  if (land?.sea !== undefined) {
    for (; y > land.sea;) { const here = land.at(x, y, z), s = land.at(x, --y, z), i = s && info(s); if (!here && s && (s.startsWith('minecraft:soul_sand') || i && sturdy(i, 'up'))) break; }
    if (y <= land.sea) return [];
  } else if (land) y = land.top(x, z);
  const r = rnd.int(4); return [new Fossil(t[FOSSILS[rnd.int(FOSSILS.length)]], [x, y, z], r, seed)];
}
