// Место постройки: мир под ней (только читаем) и то, что постройка поставила поверх. Координаты — «игры»: у сборки свои, у мира свои,
// сдвиг знает тот, кто читает (Read). Мир меняется потом одной правкой — отсюда одна отмена.
import * as B from '../world/blocks.ts';
import { CW as CLOCK, CCW as COUNTER } from '../world/blocks.ts';
const CW: Record<string, string> = CLOCK, CCW: Record<string, string> = COUNTER;
import { FLAG, info } from '../world/game.ts';
import { survives } from '../world/support.ts';
import type { GameRandom } from '../random.ts';
import type { XoroRandom } from './random.ts';
import type { Stack } from '../world/containers.ts';
import type { Folk } from '../entity/npc/job.ts';

export type Box = [number, number, number, number, number, number];
/** блок земли (undefined — пусто), верхний занятый y столбика (меньше min — пусто), самый нижний y, где можно строить, и какая высота у пустого столбика */
export type Land = { at: (x: number, y: number, z: number) => string | undefined, top: (x: number, z: number) => number, min: number, empty: number,
  /** уровень моря (в Незере — лавы) — только в сверке с игрой: там постройка сама ищет себе высоту */ sea?: number,
  /** низ для шахты и крепости, когда он не там, где дно мира: у суперплоского генератор считает от 0 */ low?: number,
  /** холодно ли там: снег вместо дождя (Biome.coldEnoughToSnow) */ cold?: (x: number, y: number, z: number) => boolean };
/** данные блока: таблица добычи и её число — вещи появятся при первом открытии */
export type Data = { id: string, Items?: any[], LootTable?: string, LootTableSeed?: string, [k: string]: any };
export type Mob = { /** рамка на стене (type — item_frame): это не моб, а сущность мира (world/entities.ts) */ frame?: { pos: number[], facing: string, item: string }, type: string, x: number, y: number, z: number, yaw: number, skin?: string, /** житель: профессия, сделки */ vil?: Folk, /** вагонетка с сундуком: таблица и число */ loot?: { table: string, seed: string }, /** вещи в ней */ items?: Stack[], /** возраст: меньше нуля — детёныш */ age?: number, /** вид и окрас — случайные, как у появившегося самого (finalizeSpawn) */ wild?: boolean, /** на стойке: ботинки, поножи, нагрудник, шлем */ worn?: ({ id: string, count: number } | null)[] };

/** карты высот игры (Heightmap): первый сверху свободный y. ground — по земле до постройки (WORLD_SURFACE_WG), surface — сейчас,
 *  floor — дно: земля до постройки без воды (OCEAN_FLOOR_WG), walk — препятствие для ходьбы или жидкость, не листва (MOTION_BLOCKING_NO_LEAVES) */
export type Height = 'ground' | 'floor' | 'surface' | 'walk';
const solid = new Map<string, boolean>();
const walks = (s: string) => { let v = solid.get(s); if (v === undefined) solid.set(s, v = !/_leaves\b/.test(s) && (!!info(s)?.collision.length || wet(s))); return v; };
export const wet = (s: string | undefined) => !!s && /^minecraft:(water|lava|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)\b|waterlogged=true/.test(s);
/** жидкость в клетке: источник воды или лавы, течёт, нет */
export const fluid = (s: string | undefined): 'water' | 'lava' | 'flow' | null => { if (!s) return null; const m = /^minecraft:(water|lava)\b(?:.*level=(\d+))?/.exec(s); return m ? +(m[2] ?? 0) ? 'flow' : m[1] as 'water' : wet(s) ? 'water' : null; };
/** целый непрозрачный куб (isSolidRender) */
export const opaque = (s: string | undefined) => { const i = s ? info(s) : null; return !!i && !!(i.flags & FLAG.occlude) && i.sturdy === 63 && !!(i.flags & FLAG.collisionFull); };
/** состояние с полным набором свойств: чего не указано — как в игре по умолчанию */
export const state = (name: string, props: Record<string, string> = {}): string => { const n = name.replace(/^minecraft:/, ''); return B.str(n, { ...B.BLOCKS[n]?.def, ...props }); };

/** «воздух пещеры»: для мира — та же пустота, отличает его только запись игры */
export const CAVE = 'minecraft:cave_air';
export class Site {
  readonly land: Land; readonly cells = new Map<string, string | null>(); readonly data = new Map<string, Data>(); readonly mobs: Mob[] = [];
  /** подстроить под соседей, когда всё встанет (markPosForPostProcessing) */
  readonly marks: [number, number, number][] = [];
  /** жидкость, которой пора течь (scheduleTick при постройке): клетки */ readonly flow: string[] = [];
  /** число мира и случайное чанка, который ставится (WorldGenRegion.getRandom) */
  seed = 0n; region?: XoroRandom;
  /** низ первой части: от него отсчитывают порчу стен бастиона */ base = 0;
  /** посадить украшение (дерево, стог) — умеет только создание мира */
  grow?: (name: string, rnd: GameRandom, x: number, y: number, z: number) => void;
  /** низ не поместился: земля тоньше постройки */
  cut = false;
  readonly cave = new Set<string>();
  private floors = new Map<string, number>(); private high = new Map<string, number>();
  /** редактор: случайное клетки (порода корабля, мох) не зависит от высоты — то же число даёт ту же постройку и на горе, и в низине */
  private steady: boolean; private zero?: number;
  constructor(land: Land, steady = false) { this.land = land; this.steady = steady; }
  /** высота постройки найдена */
  anchor(y: number) { if (this.steady) this.zero ??= y - 64; }
  /** y для случайного клетки */
  ry(y: number) { return y - (this.zero ?? 0); }
  get(x: number, y: number, z: number): string | undefined { const v = this.cells.get(x + ',' + y + ',' + z); return v === undefined ? this.land.at(x, y, z) : v ?? undefined; }
  set(x: number, y: number, z: number, s: string | null) {
    if (y < this.land.min) return; const k = x + ',' + y + ',' + z, c = x + ',' + z;
    if (s === CAVE) { s = null; this.cave.add(k); } else this.cave.delete(k);
    this.cells.set(k, s); this.data.delete(k); if (s && y > (this.high.get(c) ?? -Infinity)) this.high.set(c, y);
  }
  height(x: number, z: number, t: Height) {
    const top = this.land.top(x, z); if (t === 'ground') return Math.max(top + 1, this.land.empty);
    if (t === 'floor') { const k = x + ',' + z, f = this.floors.get(k); if (f !== undefined) return f; for (let y = top; y >= this.land.min; y--) { const s = this.land.at(x, y, z); if (s && info(s)?.collision.length) { this.floors.set(k, y + 1); return y + 1; } } return this.land.empty; }
    for (let y = Math.max(top, this.high.get(x + ',' + z) ?? top); y >= this.land.min; y--) { const s = this.get(x, y, z); if (s && (t === 'surface' || walks(s))) return y + 1; }
    return this.land.empty;
  }
  /** Block.updateFromNeighbourShapes для отмеченных: заборы, решётки, стены, ступени; половина двери повторяет другую половину */
  /** ChestBlock.updateShape: одиночный примыкает только к половинке, которая ждёт пару; половинка без соседа — одиночный */
  private chest(s: string, x: number, y: number, z: number) {
    const { name, props: p } = B.parse(s), mate = (q: Record<string, string>) => q.type === 'left' ? CW[q.facing] : q.type === 'right' ? CCW[q.facing] : ''; let type = p.type;
    for (const [d, back, a, b] of [['west', 'east', -1, 0], ['east', 'west', 1, 0], ['north', 'south', 0, -1], ['south', 'north', 0, 1]] as const) { const o = this.get(x + a, y, z + b), q = o ? B.parse(o) : null;
      if (q?.name !== name) { if (mate({ ...p, type }) === d) type = 'single'; } else if (type === 'single' && q.props.facing === p.facing && mate(q.props) === back) type = q.props.type === 'left' ? 'right' : 'left'; }
    return type === p.type ? s : B.str(name, { ...p, type });
  }
  settle() {
    for (const [x, y, z] of this.marks) { const s = this.get(x, y, z); if (!s) continue;
      if (/_door\[/.test(s)) { const low = s.includes('half=lower'), o = this.get(x, low ? y + 1 : y - 1, z), n = o?.replace(low ? 'half=upper' : 'half=lower', low ? 'half=lower' : 'half=upper'); if (n && n !== o && n !== s && /_door\[/.test(n)) this.cells.set(x + ',' + y + ',' + z, n); continue; }
      if (s.includes('snowy=')) { const n = s.replace(/snowy=\w+/, 'snowy=' + /^minecraft:(snow|snow_block|powder_snow)\b/.test(this.get(x, y + 1, z) ?? '')); if (n !== s) this.cells.set(x + ',' + y + ',' + z, n); continue; }
      if (/^minecraft:(ladder|(wall_)?torch|\w+_wall_banner)\b/.test(s)) { if (!survives(s, (a, b, c) => this.get(x + a, y + b, z + c), y - this.land.min + 1)) this.set(x, y, z, null); continue; } // стены нет — в пещере или в ещё не поставленном чанке: флаг на стыке пропадает, как в игре
      if (/^minecraft:(red|brown)_mushroom\b/.test(s)) { if (!/^minecraft:(mycelium|podzol|\w+_nylium)\b/.test(this.get(x, y - 1, z) ?? '')) this.cells.set(x + ',' + y + ',' + z, null); continue; } // пока света в чанке нет, игра считает его полным: гриб остаётся только на своей земле
      if (/^minecraft:\w*chest\[.*type=/.test(s)) { const n = this.chest(s, x, y, z); if (n !== s) this.cells.set(x + ',' + y + ',' + z, n); continue; }
      const n = B.connect(s, { north: this.get(x, y, z - 1), south: this.get(x, y, z + 1), west: this.get(x - 1, y, z), east: this.get(x + 1, y, z), up: this.get(x, y + 1, z) });
      if (n !== s) this.cells.set(x + ',' + y + ',' + z, n); }
    this.marks.length = 0;
  }
}
