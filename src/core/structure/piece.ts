// Часть структуры, которую игра строит кодом (StructurePiece): свои координаты внутри коробки, сторона, коробки из блоков, столбы вниз.
import type { GameRandom } from '../random.ts';
import { mirror, rotate, type Mirror } from './turn.ts';
import { CAVE, opaque, state, type Box, type Site } from './site.ts';

export type Dir = 'north' | 'east' | 'south' | 'west';
/** Direction.Plane.HORIZONTAL — порядок, в котором игра выбирает сторону */
export const HORIZONTAL: Dir[] = ['north', 'east', 'south', 'west'];
export const inside = (b: Box, x: number, y: number, z: number) => x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5];
export const cross = (a: Box, b: Box) => a[3] >= b[0] && a[0] <= b[3] && a[5] >= b[2] && a[2] <= b[5] && a[4] >= b[1] && a[1] <= b[4];

/** часть: коробка и как поставить её клетки в один чанк (postProcess) */
export interface Piece { box: Box; place(w: Site, rnd: GameRandom, chunk: Box): void }

/** StructurePiece.SHAPE_CHECK_BLOCKS: после постройки подстраиваются под соседей */
const CHECK = /^minecraft:(nether_brick_fence|torch|wall_torch|(oak|spruce|dark_oak|pale_oak|acacia|birch|jungle)_fence|ladder|iron_bars)\b/;
const TURN: Record<Dir, [Mirror, number]> = { north: [null, 0], south: ['lr', 0], west: ['lr', 1], east: [null, 1] };

const NONE: [Mirror, number] = [null, 0];
/** место, которое постройка может занять (isReplaceableByStructures) */
export const loose = (s: string | undefined) => !s || /^minecraft:(water|lava|bubble_column|glow_lichen|seagrass|tall_seagrass)\b/.test(s);

export abstract class Built implements Piece {
  box: Box; /** null — координаты мира */ readonly dir: Dir | null;
  /** коробка w×h×d у точки (makeBoundingBox): повёрнутая вбок меняет ширину и глубину местами */
  constructor(x: number, y: number, z: number, w: number, h: number, d: number, dir: Dir | null) {
    this.dir = dir; const side = dir === 'west' || dir === 'east'; this.box = [x, y, z, x + (side ? d : w) - 1, y + h - 1, z + (side ? w : d) - 1];
  }
  abstract place(w: Site, rnd: GameRandom, chunk: Box): void;
  /** свои координаты → мира */
  at(x: number, y: number, z: number): [number, number, number] {
    const b = this.box, d = this.dir; if (!d) return [x, y, z];
    return [d === 'west' ? b[3] - z : d === 'east' ? b[0] + z : b[0] + x, b[1] + y, d === 'north' ? b[5] - z : d === 'south' ? b[2] + z : b[2] + x];
  }
  put(w: Site, c: Box, s: string | null, x: number, y: number, z: number) {
    const p = this.at(x, y, z); if (!inside(c, ...p)) { if (s && p[1] < c[1]) w.cut = true; return; } const [m, r] = this.dir ? TURN[this.dir] : NONE;
    w.set(...p, s && s !== CAVE ? rotate(mirror(s, m), r) : s); if (s && CHECK.test(s)) w.marks.push(p);
  }
  /** что стоит (getBlock); за краем чанка — пусто */
  look(w: Site, c: Box, x: number, y: number, z: number) { const p = this.at(x, y, z); return inside(c, ...p) ? w.get(...p) : undefined; }
  fill(w: Site, c: Box, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, edge: string | null, inner = edge, /** только там, где не пусто */ solid = false) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (!solid || this.look(w, c, x, y, z)) this.put(w, c, y !== y0 && y !== y1 && x !== x0 && x !== x1 && z !== z0 && z !== z1 ? inner : edge, x, y, z);
  }
  /** раздатчик с добычей (createDispenser) */
  dispenser(w: Site, rnd: GameRandom, c: Box, x: number, y: number, z: number, facing: Dir, table: string): boolean {
    const p = this.at(x, y, z); if (!inside(c, ...p) || /^minecraft:dispenser\b/.test(w.get(...p) ?? '')) return false;
    this.put(w, c, state('dispenser', { facing }), x, y, z); w.data.set(p.join(), { id: 'minecraft:dispenser', LootTable: table, LootTableSeed: String(rnd.long()) }); return true;
  }
  /** столб вниз, пока пусто или вода (fillColumnDown) — без поворота состояния, как в игре */
  down(w: Site, c: Box, s: string, x: number, y: number, z: number) {
    const p = this.at(x, y, z); if (!inside(c, ...p)) return;
    for (; p[1] >= w.land.min; p[1]--) { if (!loose(w.get(...p))) break; w.set(...p, s); }
  }
}

/** ScatteredFeaturePiece: одиночная постройка, высоту узнаёт по земле, когда ставится первый её чанк */
export abstract class Scattered extends Built {
  /** высота ещё не найдена, пока меньше нуля — как в игре */
  floor = -1;
  /** средняя высота земли под частью в этом чанке (updateAverageGroundHeight) */
  settleOnGround(w: Site, c: Box) {
    if (this.floor >= 0) return true; let sum = 0, n = 0; const b = this.box;
    for (let z = b[2]; z <= b[5]; z++) for (let x = b[0]; x <= b[3]; x++) if (x >= c[0] && x <= c[3] && z >= c[2] && z <= c[5]) { sum += w.height(x, z, 'walk'); n++; }
    if (!n) return false;
    this.sit(Math.trunc(sum / n)); return true;
  }
  /** по самому низкому месту под всей частью (updateHeightPositionToLowestGroundHeight) */
  settleLowest(w: Site, off: number) {
    if (this.floor >= 0) return; let low = Infinity; const b = this.box;
    for (let z = b[2]; z <= b[5]; z++) for (let x = b[0]; x <= b[3]; x++) low = Math.min(low, w.height(x, z, 'walk'));
    this.sit(low, off);
  }
  private sit(y: number, off = 0) { this.floor = y; const d = y - this.box[1] + off; this.box[1] += d; this.box[4] += d; }
}

export const STEP: Record<Dir, [number, number]> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };
/** коробка от точки входа в сторону d: вбок от a до b, вниз и вверх, вглубь на len */
export const ahead = (x: number, y: number, z: number, d: Dir, a: number, b: number, low: number, high: number, len: number): Box => {
  const [dx, dz] = STEP[d], far = (v: number) => v * (len - 1);
  return dz ? [x + a, y + low, z + Math.min(0, far(dz)), x + b, y + high, z + Math.max(0, far(dz))] : [x + Math.min(0, far(dx)), y + low, z + a, x + Math.max(0, far(dx)), y + high, z + b];
};
/** куда смотрит сундук (StructurePiece.reorient): near — соседи по сторонам HORIZONTAL; ответ — номер стороны */
export function chestSide(near: (d: number) => string | undefined): number {
  const is = (s: string | undefined) => !!s && /^minecraft:chest\b/.test(s);
  const walls: number[] = []; let d = 0, pair = false; for (let i = 0; i < 4 && walls.length < 2; i++) { if (is(near(i))) { pair = true; break; } if (opaque(near(i))) walls.push(i); }
  if (!pair) { if (walls.length === 1) d = (walls[0] + 2) % 4; else for (const turn of [2, 1, 2]) if (opaque(near(d))) d = (d + turn) % 4; } // север, юг, запад, восток
  return d;
}
/** сундук с добычей (createChest): спиной к единственной стене, а нет такой — туда, где открыто. Уже стоит — второй раз не ставится */
export function putChest(w: Site, rnd: GameRandom, c: Box, p: [number, number, number], table: string): boolean {
  const near = (d: number) => { const [x, z] = STEP[HORIZONTAL[d]]; return w.get(p[0] + x, p[1], p[2] + z); }, is = (s: string | undefined) => !!s && /^minecraft:chest\b/.test(s);
  if (!inside(c, ...p) || is(w.get(...p))) return false;
  const d = chestSide(near);
  w.set(...p, state('chest', { facing: HORIZONTAL[d] })); w.data.set(p.join(), { id: 'minecraft:chest', LootTable: table, LootTableSeed: String(rnd.long()) }); return true;
}
