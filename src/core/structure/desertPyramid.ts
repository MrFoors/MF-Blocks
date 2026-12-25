// Пирамида в пустыне (DesertPyramidPiece): 21×21, шахта с сокровищами и TNT под синей плиткой, рядом засыпанная комната с подозрительным
// песком. Случайны сторона, глубина посадки (до 2 блоков), обвал и где в песке находки.
import { GameRandom } from '../random.ts';
import { HORIZONTAL, STEP, Scattered, inside, putChest, type Dir, type Piece } from './piece.ts';
import { legacyAt, longPos } from './random.ts';
import { state, type Box, type Site } from './site.ts';

type Pos = [number, number, number];
const TREASURE = 'chests/desert_pyramid', FINDS = 'archaeology/desert_pyramid';
/** рисунки: c — гладкий песчаник, o — оранжевая терракота, h — резной; строки снизу вверх */
const TOWER = ['coc', 'coc', 'oho', 'coc', 'oho', 'ooo', 'ccc'];
/** комната с песком: середина пола */
const ROOM: Pos = [16, -4, 13];

export class DesertPyramid extends Scattered {
  private chests = new Set<Dir>(); private sand = new Map<string, Pos>(); private roof: Pos = [0, 0, 0];
  constructor(rnd: GameRandom, x: number, z: number) { super(x, 64, z, 21, 15, 21, HORIZONTAL[rnd.int(4)]); }
  place(w: Site, rnd: GameRandom, c: Box) {
    this.settleLowest(w, -rnd.int(3)); w.anchor(this.box[1]);
    const plain = state('sandstone'), cut = state('cut_sandstone'), rune = state('chiseled_sandstone'), clay = state('orange_terracotta'), blue = state('blue_terracotta'), slab = state('sandstone_slab');
    const stairs = (facing: Dir) => state('sandstone_stairs', { facing }), paint: Record<string, string> = { c: cut, o: clay, h: rune };
    const fill = (a: Pos, b: Pos, s: string | null, inner = s) => this.fill(w, c, ...a, ...b, s, inner), put = (s: string | null, x: number, y: number, z: number) => this.put(w, c, s, x, y, z);
    /** то же с другой стороны прохода: слева и зеркально справа */
    const both = (f: (x: (v: number) => number, right: boolean) => void) => { f(v => v, false); f(v => 20 - v, true); };
    const span = (x: (v: number) => number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: string | null, inner = s) => fill([Math.min(x(x0), x(x1)), y0, z0], [Math.max(x(x0), x(x1)), y1, z1], s, inner);

    fill([0, -4, 0], [20, 0, 20], plain); // основание и ступенчатый купол
    for (let i = 1; i <= 9; i++) { fill([i, i, i], [20 - i, i, 20 - i], plain); fill([i + 1, i, i + 1], [19 - i, i, 19 - i], null); }
    for (let x = 0; x < 21; x++) for (let z = 0; z < 21; z++) this.down(w, c, plain, x, -5, z);
    both(x => { // башни
      span(x, 0, 0, 0, 4, 9, 4, plain, null); span(x, 1, 10, 1, 3, 10, 3, plain); const mid = x(2);
      put(stairs('north'), mid, 10, 0); put(stairs('south'), mid, 10, 4); put(stairs('east'), mid - 2, 10, 2); put(stairs('west'), mid + 2, 10, 2);
    });
    fill([8, 0, 0], [12, 4, 4], plain, null); fill([9, 1, 0], [11, 3, 4], null); // вход
    for (const [x, y] of [[9, 1], [9, 2], [9, 3], [10, 3], [11, 3], [11, 2], [11, 1]]) put(cut, x, y, 1);
    both(x => { span(x, 4, 1, 1, 8, 3, 3, plain, null); span(x, 4, 1, 2, 8, 2, 2, null); }); // проходы в башни
    fill([5, 4, 5], [15, 4, 15], plain); fill([9, 4, 9], [11, 4, 11], null); // потолок зала с проёмом
    for (const x of [8, 12]) for (const z of [8, 12]) fill([x, 1, z], [x, 3, z], cut);
    both(x => span(x, 1, 1, 5, 4, 4, 11, plain));
    both(x => span(x, 6, 7, 9, 6, 7, 11, plain)); both(x => span(x, 5, 5, 9, 5, 7, 11, cut));
    both(x => { put(null, x(5), 5, 10); put(null, x(5), 6, 10); put(null, x(6), 6, 10); });
    both(x => span(x, 2, 4, 4, 2, 6, 4, null)); // лестницы наверх
    both(x => { put(stairs('north'), x(2), 4, 5); put(stairs('north'), x(2), 3, 4); });
    both(x => span(x, 1, 1, 3, 2, 2, 3, plain));
    both((x, right) => { put(plain, x(1), 1, 2); put(slab, x(1), 2, 2); put(stairs(right ? 'east' : 'west'), x(2), 1, 2); });
    both(x => span(x, 4, 3, 5, 4, 3, 17, plain)); fill([3, 1, 5], [4, 2, 16], null); fill([15, 1, 5], [16, 2, 16], null); // боковые коридоры: правый в игре сдвинут на блок
    for (let z = 5; z <= 17; z += 2) both(x => { put(cut, x(4), 1, z); put(rune, x(4), 2, z); });
    for (const [x, z] of [[10, 7], [10, 8], [9, 9], [11, 9], [8, 10], [12, 10], [7, 10], [13, 10], [9, 11], [11, 11], [10, 12], [10, 13]]) put(clay, x, 0, z);
    put(blue, 10, 0, 10);
    for (const x of [0, 20]) TOWER.forEach((row, y) => [...row].forEach((k, i) => put(paint[k], x, y + 2, i + 1))); // узор башен: сбоку и спереди
    for (const x of [2, 18]) TOWER.forEach((row, y) => [...row].forEach((k, i) => put(paint[k], x + i - 1, y + 2, 0)));
    fill([8, 4, 0], [12, 6, 0], cut); put(null, 8, 6, 0); put(null, 12, 6, 0); put(clay, 9, 5, 0); put(rune, 10, 5, 0); put(clay, 11, 5, 0);
    fill([8, -14, 8], [12, -11, 12], cut); fill([8, -10, 8], [12, -10, 12], rune); fill([8, -9, 8], [12, -9, 12], cut); fill([8, -8, 8], [12, -1, 12], plain); // шахта
    fill([9, -11, 9], [11, -1, 11], null); put(state('stone_pressure_plate'), 10, -11, 10); fill([9, -13, 9], [11, -13, 11], state('tnt'), null);
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const x = 10 + dx * 2, z = 10 + dz * 2; put(null, x, -11, z); put(null, x, -10, z); put(rune, x + dx, -10, z + dz); put(cut, x + dx, -11, z + dz); } // ниши под сундуки
    for (const d of HORIZONTAL) { const [dx, dz] = STEP[d]; if (!this.chests.has(d) && putChest(w, rnd, c, this.at(10 + dx * 2, -11, 10 + dz * 2), TREASURE)) this.chests.add(d); }
    this.cellar(w, c, { plain, cut, rune, clay, blue, step: state('sandstone_stairs', { facing: 'west' }) });
  }
  private cellar(w: Site, c: Box, { plain, cut, rune, clay, blue, step }: Record<string, string>) {
    const [x, y, z] = ROOM, sand = state('sand'), put = (s: string, a: number, b: number, d: number) => this.put(w, c, s, a, b, d);
    for (let i = 0; i < 3; i++) put(step, 13 + i, -1 - i, 17);
    const flip = w.region!.bool(); // завал на лестнице
    for (let i = -4; i <= 0; i++) put(sand, x + i, y + 4, z + 4);
    put(sand, x - 2, y + 3, z + 4); put(flip ? sand : plain, x - 1, y + 3, z + 4); put(flip ? plain : sand, x, y + 3, z + 4);
    put(sand, x - 1, y + 2, z + 4); put(plain, x, y + 2, z + 4); put(sand, x, y + 1, z + 4);
    for (const [h, s] of [[y + 1, cut], [y + 2, rune], [-1, cut]] as [number, string][]) // стены — только там, где не пусто
      for (const [x0, z0, x1, z1] of [[-3, -3, -3, 2], [3, -3, 3, 2], [-3, -3, 3, -2], [-3, 3, 3, 3]]) this.fill(w, c, x + x0, h, z + z0, x + x1, h, z + z1, s, s, true);
    const find = (a: number, b: number, d: number) => { const p = this.at(a, b, d); this.sand.set(p.join(), p); };
    for (let h = 1; h <= 3; h++) for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) find(x + i, y + h, z + k);
    for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) put(w.region!.float() < Math.fround(.33) ? plain : sand, x + i, y + 4, z + k); // обвалившийся потолок
    const p = this.at(x - 2, y + 4, z - 2), r = legacyAt(new GameRandom(w.seed).long(), p[0], w.ry(p[1]), p[2]); this.roof = this.at(x - 2 + r.int(5), y + 4, z - 2 + r.int(5));
    put(blue, x, y, z); for (const [i, k] of [[1, -1], [1, 1], [-1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2], [3, 0], [-3, 0], [0, 3], [0, -3]]) put(clay, x + i, y, z + k);
    for (const [i, k] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) { find(x + i, y + 1, z + k); find(x + i, y + 2, z + k); }
    for (const [i, k] of [[4, 0], [-4, 0], [0, -4]]) { put(cut, x + i, y + 1, z + k); put(rune, x + i, y + 2, z + k); }
  }
  /** песок комнаты (DesertPyramidStructure.afterPlace): 5–7 клеток с находками и одна в потолке, остальное — обычный */
  finish(w: Site, c: Box) {
    const find = (p: Pos) => { if (!inside(c, ...p)) return; w.set(...p, state('suspicious_sand')); w.data.set(p.join(), { id: 'minecraft:brushable_block', LootTable: FINDS, LootTableSeed: String(longPos(p[0], w.ry(p[1]), p[2])) }); };
    find(this.roof);
    const l = [...this.sand.values()].sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]), b = this.box, mid = (i: number) => b[i] + (b[i + 3] - b[i] + 1 >> 1), r = legacyAt(new GameRandom(w.seed).long(), mid(0), w.ry(mid(1)), mid(2));
    for (let i = l.length; i > 1; i--) { const k = r.int(i); [l[i - 1], l[k]] = [l[k], l[i - 1]]; }
    let n = Math.min(l.length, 5 + r.int(3)); for (const p of l) if (n-- > 0) find(p); else if (inside(c, ...p)) w.set(...p, state('sand'));
  }
}
export const finishPyramid = (w: Site, [p]: Piece[], c: Box) => (p as DesertPyramid).finish(w, c);
