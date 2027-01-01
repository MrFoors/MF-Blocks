// Заготовка чанка для генерации мира (ProtoChunk) и окно 3×3 для украшений (WorldGenRegion) — docs/worldgen.md, раздел 1.
// Это ещё не мир: в World чанк попадает готовым. Координаты всюду — мира; низ — min, а не ноль. Воздух — undefined.
import { regionRandom, type XoroRandom } from '../structure/random.ts';
import { info } from '../world/game.ts';
import { CAVE, wet, type Data, type Mob } from '../structure/site.ts';
import type { Zoom } from './zoom.ts';
import { nameOf } from './blocks.ts';

/** низ и высота обычного мира */
export const MIN_Y = -64, HEIGHT = 384;

/** состояния ↔ номера, одна палитра на весь мир; 0 — воздух, 1 — «воздух пещеры» (для чтения — тот же воздух, отличает его запись игры) */
export class Palette {
  readonly list: string[] = ['', CAVE]; private ids = new Map(this.list.map((s, i) => [s, i]));
  id(s: string | null | undefined) { if (!s) return 0; let i = this.ids.get(s); if (i === undefined) this.ids.set(s, i = this.list.push(s) - 1); return i; }
  private traits = new Uint8Array(1024);
  /** что за блок для карт высот — битами (SOLID…), по номеру: строку разбираем один раз */
  is(i: number) { if (i >= this.traits.length) { const a = new Uint8Array(Math.max(i + 1, this.traits.length * 2)); a.set(this.traits); this.traits = a; } const v = this.traits[i]; if (v) return v; const s = this.list[i]; return this.traits[i] = ANY | (solid(s) ? SOLID : 0) | (blocks(s) ? BLOCKS : 0) | (walks(s) ? WALKS : 0) | (/^minecraft:(water|lava)\b/.test(s) ? LIQUID : 0); }
}
const ANY = 1, SOLID = 2, BLOCKS = 4, WALKS = 8, LIQUID = 16;

/** карты высот игры. _WG — земля до украшений: после freeze() не меняются */
export type HeightMap = 'WORLD_SURFACE_WG' | 'OCEAN_FLOOR_WG' | 'WORLD_SURFACE' | 'OCEAN_FLOOR' | 'MOTION_BLOCKING' | 'MOTION_BLOCKING_NO_LEAVES';
const memo = (f: (s: string) => boolean) => { const m = new Map<string, boolean>(); return (s: string) => { let v = m.get(s); if (v === undefined) m.set(s, v = f(s)); return v; }; };
// в игре — тег blocks_motion_in_heightmap: почти то же, что форма для столкновений; исключения — ниже, сверены со всем тегом (tests/worldgen-plants.test.ts)
const LOW = /(^|_)carpet$|^(ladder|repeater|comparator|lily_pad|cocoa|shelf_mushroom|end_rod|chorus_plant|chorus_flower|pitcher_crop|sea_pickle|scaffolding|(flowering_)?azalea|big_dripleaf|heavy_core|flower_pot)$|^potted_|candle$|_skull$|(?<!piston)_head$|copper_golem_statue$/, FLAT = /^(moving_piston|sculk_vein)$|_hanging_sign$|_pressure_plate$|_banner$|^dead_\w+_coral/;
/** считается ли блок твёрдым в картах высот */
export const solid = memo(s => { const n = s.replace(/^minecraft:|\[.*/g, ''); return FLAT.test(n) || !!info(s)?.collision.length && !LOW.test(n); }), blocks = memo(s => solid(s) || wet(s)), walks = memo(s => blocks(s) && !/_leaves\b/.test(s));
const TEST: Record<HeightMap, number> = { WORLD_SURFACE_WG: ANY, OCEAN_FLOOR_WG: SOLID, WORLD_SURFACE: ANY, OCEAN_FLOOR: SOLID, MOTION_BLOCKING: BLOCKS, MOTION_BLOCKING_NO_LEAVES: WALKS };
const NONE = 32767, SPARE: Int32Array[] = [];
/** биомы чанка клетками 4×4×4 — с каймой в одну клетку, она нужна размытым границам: 6×6×(высота / 4), порядок z, x, y; names — имена по номерам */
export type Zones = { ids: Uint8Array, names: string[], zoom: Zoom };

export class Chunk {
  readonly cx: number; readonly cz: number; readonly pal: Palette; readonly min: number; readonly height: number; /** сколько слоёв снизу занимает земля (getGenDepth): в Незере — половину, и неба над ней нет */ readonly deep: number;
  /** клетки слоями снизу вверх: (y − min) · 256 + z · 16 + x */
  readonly ids: Uint16Array;
  /** сундуки, рассадники: «x,y,z» → данные; мобы; что подстроить под соседей, когда чанк готов (markPosForPostProcessing) */
  readonly data = new Map<string, Data>(); readonly mobs: Mob[] = []; readonly marks: [number, number, number][] = [];
  private maps = new Map<HeightMap, Int16Array>(); /** те же карты подряд: base — «_WG», после freeze() не меняется */ private live: { base: boolean, m: Int16Array }[] = []; private frozen = false;
  zones: Zones | null = null; private all: Set<string> | null = null;
  /** какие биомы есть в чанке и сразу за краем */ get around() { if (!this.all) { this.all = new Set(); if (!this.zones) this.all.add('plains'); else { const { ids, names } = this.zones; for (let i = 0, was = -1; i < ids.length; i++) if (ids[i] !== was) this.all.add(names[was = ids[i]]); } } return this.all; }
  /** какие биомы в самом чанке */ get biomes() { const o = new Set<string>(), q = this.zones, n = this.height >> 2; if (!q) return this.around; for (let c = 0; c < 36; c++) if (c % 6 % 5 && Math.floor(c / 6) % 5) for (let y = 0; y < n; y++) o.add(q.names[q.ids[c * n + y]]); return o; }
  /** биом клетки, граница размыта (zoom.ts) */
  biome(x: number, y: number, z: number): string {
    const { zones: q, around } = this; if (!q) return 'plains'; if (around.size === 1) return q.names[q.ids[0]]; const n = this.height >> 2, X = this.cx * 4 - 1, Z = this.cz * 4 - 1, lo = this.min >> 2;
    { const b = (y - 2 >> 2) - lo; if (b >= 0 && b < n - 1) { const { ids } = q, i = (((z - 2 >> 2) - Z) * 6 + (x - 2 >> 2) - X) * n + b, v = ids[i]; if (ids[i + 1] === v && ids[i + n] === v && ids[i + n + 1] === v && ids[i + 6 * n] === v && ids[i + 6 * n + 1] === v && ids[i + 7 * n] === v && ids[i + 7 * n + 1] === v) return q.names[v]; } } // все восемь узлов — один биом: ближайший искать незачем
    return q.zoom.biome(x, y, z, (a, b, c) => q.names[q.ids[((c - Z) * 6 + a - X) * n + Math.max(0, Math.min(n - 1, b - lo))]]);
  }
  constructor(cx: number, cz: number, pal: Palette, min = MIN_Y, height = HEIGHT, ids = new Uint16Array(256 * height), deep = height) { this.deep = deep; this.cx = cx; this.cz = cz; this.pal = pal; this.min = min; this.height = height; this.ids = ids; }
  /** место клетки в ids; −1 — выше или ниже мира. x, z — этого чанка, проверяет вызывающий */
  index(x: number, y: number, z: number) { y -= this.min; return y < 0 || y >= this.height ? -1 : y << 8 | (z & 15) << 4 | x & 15; }
  idAt(x: number, y: number, z: number) { const i = this.index(x, y, z); return i < 0 ? 0 : this.ids[i]; }
  get(x: number, y: number, z: number): string | undefined { const v = this.idAt(x, y, z); return v > 1 ? this.pal.list[v] : undefined; }
  /** поставить; null — воздух. Данные клетки стираются: новые класть после. Выше и ниже мира — ничего */
  set(x: number, y: number, z: number, s: string | null) {
    const i = this.index(x, y, z); if (i < 0) return; this.put(i, this.pal.id(s)); if (this.data.size) this.data.delete(x + ',' + y + ',' + z);
    const c = i & 255; for (let n = 0; n < this.live.length; n++) { const { base, m } = this.live[n]; if (m[c] !== NONE && y >= m[c] - 1 && !(base && this.frozen)) m[c] = NONE; }
  }
  /** записать номер в клетку ids. Пока открыт журнал — помнит, что было: место, было, стало */
  put(i: number, id: number) { let l = this.log; if (l) { const n = this.logged; if (n + 3 > l.length) { this.log = new Int32Array(l.length * 2); this.log.set(l); l = this.log; } l[n] = i; l[n + 1] = this.ids[i]; l[n + 2] = id; this.logged = n + 3; } this.ids[i] = id; if (i >> 8 >= this.roof) this.roof = (i >> 8) + 1; }
  /** вырезать: карты высот живые */ dig(i: number, id: number) { this.ids[i] = id; if (id && i >> 8 >= this.roof) this.roof = (i >> 8) + 1; for (let n = 0; n < this.live.length; n++) this.live[n].m[i & 255] = NONE; }
  /** заменить клетку, пока строится земля: карты высот живые, жидкость потом потечёт */
  paint(i: number, id: number, x: number, y: number, z: number) { if (this.ids[i] < 2 !== id < 2) this.dig(i, id); else this.ids[i] = id; if (id && this.pal.is(id) & LIQUID) this.marks.push([x, y, z]); }
  /** земля целиком — из модуля на Rust */ land(ids: Uint16Array) { this.ids.set(ids); this.maps.clear(); this.live.length = 0; }
  /** журнал правок; память под него — одна на все чанки по очереди: руда меняет в чанке десятки тысяч клеток */ private log: Int32Array | null = null; logged = 0;
  get recording() { return !!this.log; } /** правки журнала с места from */ since(from: number, f: (at: number, id: number) => void) { const l = this.log!; for (let i = from; i < this.logged; i += 3) f(l[i], l[i + 2]); }
  /** сколько слоёв снизу не пусты; выше — точно воздух */ get filled() { return this.maps.size ? Math.min(this.roof, this.height) : this.height; }
  record() { this.log = SPARE.pop() ?? new Int32Array(49152); this.logged = 0; }
  /** вернуть, как было до журнала: чанк снова без украшений. Ответ годен до следующего record() */
  undo() { const l = this.log!.subarray(0, this.logged); SPARE.push(this.log!); this.log = null; for (let i = l.length - 3; i >= 0; i -= 3) this.ids[l[i]] = l[i + 1]; for (const [k, m] of this.maps) if (!(this.frozen && k.endsWith('_WG'))) m.fill(NONE); this.data.clear(); return l; }
  /** выше этого слоя — только воздух: столбик ищем отсюда, а не с самого неба. Считается с первой картой высот — земля к этому времени уже стоит */ private roof = 0;
  /** первый сверху свободный y столбика (Heightmap.getFirstAvailable); пусто — min */
  top(k: HeightMap, x: number, z: number) {
    let m = this.maps.get(k); if (!m) { if (this.frozen && k.endsWith('_WG')) throw new Error('карта ' + k + ' не снята'); if (!this.maps.size) { let i = this.ids.length - 1; while (i >= 0 && this.ids[i] < 2) i--; this.roof = (i >> 8) + 1; } this.maps.set(k, m = new Int16Array(256).fill(NONE)); this.live.push({ base: k.endsWith('_WG'), m }); }
    const c = (z & 15) << 4 | x & 15; if (m[c] !== NONE) return m[c]; let y = this.roof;
    const bit = TEST[k]; for (; y > 0; y--) { const v = this.ids[y - 1 << 8 | c]; if (v > 1 && this.pal.is(v) & bit) break; }
    return m[c] = y + this.min;
  }
  /** земля готова (шаг А): карты _WG снимаются и больше не меняются */
  freeze() { for (const k of ['WORLD_SURFACE_WG', 'OCEAN_FLOOR_WG'] as HeightMap[]) for (let c = 0; c < 256; c++) this.top(k, c & 15, c >> 4); this.frozen = true; }
}

/** окно для украшений чанка (cx, cz): читать и писать можно в нём и в восьми соседних, у всех шаг А уже готов */
export class Region {
  readonly cx: number; readonly cz: number; /** число мира */ readonly seed: bigint; /** девять чанков рядами */ readonly around: Chunk[];
  constructor(seed: bigint, cx: number, cz: number, chunk: (cx: number, cz: number) => Chunk) { this.seed = seed; this.cx = cx; this.cz = cz; this.around = Array.from({ length: 9 }, (_, i) => chunk(cx - 1 + i % 3, cz - 1 + Math.floor(i / 3))); }
  get min() { return this.around[4].min; } get height() { return this.around[4].height; } /** без неба: всюду темно */ get dark() { return this.around[4].deep < this.around[4].height; }
  /** случайное самого окна (WorldGenRegion.getRandom) — одно на все украшения чанка */ private own: XoroRandom | null = null; get random() { return this.own ??= regionRandom(this.seed, this.cx, this.cz); }
  /** чанк этой клетки; нет — она за окном */
  chunk(x: number, z: number): Chunk | undefined { const a = (x >> 4) - this.cx + 1, b = (z >> 4) - this.cz + 1; return a < 0 || a > 2 || b < 0 || b > 2 ? undefined : this.around[b * 3 + a]; }
  get(x: number, y: number, z: number) { return this.chunk(x, z)?.get(x, y, z); }
  /** имя блока без свойств; пусто — air */ name(x: number, y: number, z: number) { const c = this.chunk(x, z), i = c ? c.index(x, y, z) : -1, v = i < 0 ? 0 : c!.ids[i]; return v ? nameOf(c!.pal.list[v]) : 'air'; }
  /** false — за окном, не поставлено (ensureCanWrite) */
  set(x: number, y: number, z: number, s: string | null) { const c = this.chunk(x, z); c?.set(x, y, z, s); return !!c; }
  top(k: HeightMap, x: number, z: number) { const c = this.chunk(x, z); if (!c) throw new Error(`высота за окном чанка ${this.cx}, ${this.cz}: ${x}, ${z}`); return c.top(k, x, z); }
  /** биом клетки мира; за окном — равнина */
  biome(x: number, y: number, z: number): string { return this.chunk(x, z)?.biome(x, y, z) ?? 'plains'; }
  /** какие биомы есть в окне — чьи украшения пробовать */ get near() { const o = new Set<string>(); for (const c of this.around) for (const b of c.biomes) o.add(b); return o; }
}
