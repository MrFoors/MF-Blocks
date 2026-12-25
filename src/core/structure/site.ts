// Место постройки: мир под ней (только читаем) и то, что постройка поставила поверх. Координаты — «игры»: у сборки свои, у мира свои,
// сдвиг знает тот, кто читает (Read). Мир меняется потом одной правкой — отсюда одна отмена.
import * as B from '../world/blocks.ts';
import { FLAG, info } from '../world/game.ts';
import type { Folk } from '../entity/npc/job.ts';

export type Box = [number, number, number, number, number, number];
/** блок земли (undefined — пусто), верхний занятый y столбика (меньше min — пусто), самый нижний y, где можно строить, и какая высота у пустого столбика */
export type Land = { at: (x: number, y: number, z: number) => string | undefined, top: (x: number, z: number) => number, min: number, empty: number };
/** данные блока: таблица добычи и её число — вещи появятся при первом открытии */
export type Data = { id: string, Items?: any[], LootTable?: string, LootTableSeed?: string, [k: string]: any };
export type Mob = { type: string, x: number, y: number, z: number, yaw: number, skin?: string, /** житель: профессия, сделки */ vil?: Folk };

/** карты высот игры (Heightmap): первый сверху свободный y. ground — по земле до постройки (WORLD_SURFACE_WG), surface — сейчас,
 *  walk — препятствие для ходьбы или жидкость, не листва (MOTION_BLOCKING_NO_LEAVES) */
export type Height = 'ground' | 'surface' | 'walk';
const solid = new Map<string, boolean>();
const walks = (s: string) => { let v = solid.get(s); if (v === undefined) solid.set(s, v = !/_leaves\b/.test(s) && (!!info(s)?.collision.length || wet(s))); return v; };
export const wet = (s: string | undefined) => !!s && /^minecraft:(water|lava|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)\b|waterlogged=true/.test(s);
/** целый непрозрачный куб (isSolidRender) */
export const opaque = (s: string | undefined) => { const i = s ? info(s) : null; return !!i && !!(i.flags & FLAG.occlude) && i.sturdy === 63 && !!(i.flags & FLAG.collisionFull); };
/** состояние с полным набором свойств: чего не указано — как в игре по умолчанию */
export const state = (name: string, props: Record<string, string> = {}): string => { const n = name.replace(/^minecraft:/, ''); return B.str(n, { ...B.BLOCKS[n]?.def, ...props }); };

export class Site {
  readonly land: Land; readonly cells = new Map<string, string | null>(); readonly data = new Map<string, Data>(); readonly mobs: Mob[] = [];
  /** подстроить под соседей, когда всё встанет (markPosForPostProcessing) */
  readonly marks: [number, number, number][] = [];
  private high = new Map<string, number>();
  constructor(land: Land) { this.land = land; }
  get(x: number, y: number, z: number): string | undefined { const v = this.cells.get(x + ',' + y + ',' + z); return v === undefined ? this.land.at(x, y, z) : v ?? undefined; }
  set(x: number, y: number, z: number, s: string | null) {
    if (y < this.land.min) return; const k = x + ',' + y + ',' + z, c = x + ',' + z;
    this.cells.set(k, s); this.data.delete(k); if (s && y > (this.high.get(c) ?? -Infinity)) this.high.set(c, y);
  }
  height(x: number, z: number, t: Height) {
    const top = this.land.top(x, z); if (t === 'ground') return Math.max(top + 1, this.land.empty);
    for (let y = Math.max(top, this.high.get(x + ',' + z) ?? top); y >= this.land.min; y--) { const s = this.get(x, y, z); if (s && (t === 'surface' || walks(s))) return y + 1; }
    return this.land.empty;
  }
  /** Block.updateFromNeighbourShapes для отмеченных: заборы, решётки, стены, ступени */
  settle() {
    for (const [x, y, z] of this.marks) { const s = this.get(x, y, z); if (!s) continue;
      const n = B.connect(s, { north: this.get(x, y, z - 1), south: this.get(x, y, z + 1), west: this.get(x - 1, y, z), east: this.get(x + 1, y, z), up: this.get(x, y + 1, z) });
      if (n !== s) this.cells.set(x + ',' + y + ',' + z, n); }
    this.marks.length = 0;
  }
}
