// Храм в джунглях (JungleTemplePiece): 12×10×15, стены вперемешку из булыжника и мшистого. Внизу две ловушки — нить, провод, раздатчик со
// стрелами — и тайник: три рычага и липкие поршни. Два сундука: у второй ловушки и в тайнике.
import type { GameRandom } from '../random.ts';
import { HORIZONTAL, Scattered, putChest, type Dir } from './piece.ts';
import { state, type Box, type Site } from './site.ts';

type Cells = [number, number, number, number, number, number];
const LOOT = 'chests/jungle_temple', ARROWS = 'chests/jungle_temple_dispenser';
/** коробки из камня по порядку игры: каждая клетка тратит случайное число, даже чужая чанку */
const BODY: Cells[] = [[0, -4, 0, 11, 0, 14], [2, 1, 2, 9, 2, 2], [2, 1, 12, 9, 2, 12], [2, 1, 3, 2, 2, 11], [9, 1, 3, 9, 2, 11], [1, 3, 1, 10, 6, 1], [1, 3, 13, 10, 6, 13], [1, 3, 2, 1, 6, 12], [10, 3, 2, 10, 6, 12], [2, 3, 2, 9, 3, 12], [2, 6, 2, 9, 6, 12], [3, 7, 3, 8, 7, 11], [4, 8, 4, 7, 8, 10]];
const ROOMS: Cells[] = [[3, 1, 3, 8, 2, 11], [4, 3, 6, 7, 3, 9], [2, 4, 2, 9, 5, 12], [4, 6, 5, 7, 6, 9], [5, 7, 6, 6, 7, 8], [5, 1, 2, 6, 2, 2], [5, 2, 12, 6, 2, 12], [5, 5, 1, 6, 5, 1], [5, 5, 13, 6, 5, 13], [1, 5, 5, 1, 5, 5], [10, 5, 5, 10, 5, 5], [1, 5, 9, 1, 5, 9], [10, 5, 9, 10, 5, 9]];
const post = (x: number, y0: number, y1: number, z: number): Cells => [x, y0, z, x, y1, z];
const TRIM: Cells[] = [...[0, 14].flatMap(z => [2, 4, 7, 9].map(x => post(x, 4, 5, z))), [5, 6, 0, 6, 6, 0], ...[0, 11].flatMap(x => [...[2, 4, 6, 8, 10, 12].map(z => post(x, 4, 5, z)), post(x, 6, 6, 5), post(x, 6, 6, 9)]),
  ...[2, 12].flatMap(z => [2, 9].map(x => post(x, 7, 9, z))), ...[4, 10].flatMap(z => [4, 7].map(x => post(x, 9, 9, z))), [5, 9, 7, 6, 9, 7]];
const STEPS: [Dir, number, number, number][] = [['north', 5, 9, 6], ['north', 6, 9, 6], ['south', 5, 9, 8], ['south', 6, 9, 8], ...[4, 5, 6, 7].map((x): [Dir, number, number, number] => ['north', x, 0, 0]), ...[4, 7].flatMap(x => [0, 1, 2].map((i): [Dir, number, number, number] => ['north', x, 1 + i, 8 + i]))];

export class JungleTemple extends Scattered {
  private done = new Set<string>();
  constructor(rnd: GameRandom, x: number, z: number) { super(x, 64, z, 12, 10, 15, HORIZONTAL[rnd.int(4)]); }
  place(w: Site, rnd: GameRandom, c: Box) {
    if (!this.settleOnGround(w, c)) return;
    const plain = state('cobblestone'), moss = state('mossy_cobblestone'), put = (s: string | null, x: number, y: number, z: number) => this.put(w, c, s, x, y, z), air = (...b: Cells) => this.fill(w, c, ...b, null);
    const stone = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) put(rnd.float() < Math.fround(.4) ? plain : moss, x, y, z); };
    const stairs = (facing: Dir) => state('cobblestone_stairs', { facing }), hook = (facing: Dir) => state('tripwire_hook', { facing, attached: 'true' });
    const sides = (name: string, v: string, ds: string, more: Record<string, string> = {}) => state(name, { ...Object.fromEntries(HORIZONTAL.filter(d => ds.includes(d[0])).map(d => [d, v])), ...more }), wire = (ds: string, more = {}) => sides('redstone_wire', 'side', ds, more), string = (ds: string) => sides('tripwire', 'true', ds, { attached: 'true' });
    const once = (k: string, f: () => boolean) => { if (!this.done.has(k) && f()) this.done.add(k); };

    for (const b of BODY) stone(...b); for (const b of ROOMS) air(...b); for (const b of TRIM) stone(...b); for (const [d, ...p] of STEPS) put(stairs(d), ...p);
    stone(4, 1, 9, 4, 1, 9); stone(7, 1, 9, 7, 1, 9); stone(4, 1, 10, 7, 2, 10); stone(5, 4, 5, 6, 4, 5); put(stairs('east'), 4, 4, 5); put(stairs('west'), 7, 4, 5);
    for (let i = 0; i < 4; i++) { put(stairs('south'), 5, -i, 6 + i); put(stairs('south'), 6, -i, 6 + i); air(5, -i, 7 + i, 6, -i, 9 + i); } // спуск
    air(1, -3, 12, 10, -1, 13); air(1, -3, 1, 3, -1, 13); air(1, -3, 1, 9, -1, 5);
    for (let z = 1; z <= 13; z += 2) stone(1, -3, z, 1, -2, z); for (let z = 2; z <= 12; z += 2) stone(1, -1, z, 3, -1, z);
    stone(2, -2, 1, 5, -2, 1); stone(7, -2, 1, 9, -2, 1); stone(6, -3, 1, 6, -3, 1); stone(6, -1, 1, 6, -1, 1);
    // первая ловушка: нить поперёк коридора
    put(hook('east'), 1, -3, 8); put(hook('west'), 4, -3, 8); put(string('ew'), 2, -3, 8); put(string('ew'), 3, -3, 8);
    for (let z = 7; z >= 2; z--) put(wire('ns'), 5, -3, z); put(wire('nw'), 5, -3, 1); put(wire('ew'), 4, -3, 1); put(moss, 3, -3, 1);
    once('1', () => this.dispenser(w, rnd, c, 3, -2, 1, 'north', ARROWS)); put(sides('vine', 'true', 's'), 3, -2, 2);
    // вторая — перед сундуком
    put(hook('north'), 7, -3, 1); put(hook('south'), 7, -3, 5); for (const z of [2, 3, 4]) put(string('ns'), 7, -3, z);
    put(wire('ew'), 8, -3, 6); put(wire('sw'), 9, -3, 6); put(wire('n', { south: 'up' }), 9, -3, 5); put(moss, 9, -3, 4); put(wire('ns'), 9, -2, 4);
    once('2', () => this.dispenser(w, rnd, c, 9, -2, 3, 'west', ARROWS)); put(sides('vine', 'true', 'e'), 8, -1, 3); put(sides('vine', 'true', 'e'), 8, -2, 3);
    once('chest', () => putChest(w, rnd, c, this.at(8, -3, 3), LOOT));
    for (const [x, y, z] of [[9, -3, 2], [8, -3, 1], [4, -3, 5], [5, -2, 5], [5, -1, 5], [6, -3, 5], [7, -2, 5], [7, -1, 5], [8, -3, 5]]) put(moss, x, y, z);
    stone(9, -1, 1, 9, -1, 5);
    // тайник с рычагами
    air(8, -3, 8, 10, -1, 10); for (const x of [8, 9, 10]) { put(state('chiseled_stone_bricks'), x, -2, 11); put(state('lever', { facing: 'north', face: 'wall' }), x, -2, 12); }
    stone(8, -3, 8, 8, -3, 10); stone(10, -3, 8, 10, -3, 10); put(moss, 10, -2, 9); put(wire('ns'), 8, -2, 9); put(wire('ns'), 8, -2, 10); put(wire('nsew'), 10, -1, 9);
    put(state('sticky_piston', { facing: 'up' }), 9, -2, 8); put(state('sticky_piston', { facing: 'west' }), 10, -2, 8); put(state('sticky_piston', { facing: 'west' }), 10, -1, 8); put(state('repeater', { facing: 'north' }), 10, -2, 10);
    once('hidden', () => putChest(w, rnd, c, this.at(9, -3, 10), LOOT));
  }
}
