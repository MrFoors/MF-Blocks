// Бесконечный мир: любой кусок 64×64 по числу мира, в любом порядке — один и тот же. Без браузера: файлы игры и толщу даёт хозяин.
// В игре два соседних чанка украшаются по очереди, и стык зависит от того, кто успел первым. Здесь каждый чанк украшает чистую толщу вокруг себя,
// его правки запоминаются отдельно; готовый чанк — толща плюс правки девяти соседей, в порядке украшений (сначала жеоды, потом породы, руды…)
import type { Area, Dump } from '../world/world.ts';
import { runs } from '../world/mend.ts';
import type { Data } from '../structure/site.ts';
import { Carvers } from './carver.ts';
import { Chunk, HEIGHT, MIN_Y, Palette, Region } from './chunk.ts';
import type { Files } from './density.ts';
import { Decorator, UNDER } from './features.ts';
import { Terrain } from './terrain.ts';
import { Climate } from './climate.ts';
import { climateTable } from './climateTable.ts';
import { Surface, loadRules, type Warm } from './surface.ts';
import { Zoom } from './zoom.ts';
import { holds } from './blocks.ts';
import { needsSupport } from '../world/support.ts';

/** версия генерации: пишется в мир. Меняешь то, от чего зависят блоки, — новый номер, а прежний мир создаётся по-прежнему. 1 — всюду равнина, голый камень; 2 — биомы и поверхность; 3 — растения без деревьев, лёд и снег */
export const GEN = 3;
/** правило материала первой версии: без поверхности */
export const BARE = { type: 'sequence', sequence: ['bedrock_floor', 'overworld/copper_ore_vein', 'overworld/iron_ore_vein', 'overworld/underground'] };
export const TILE = 4; const PLAIN = 'plains', CH = 64, SIDE = TILE + 4;
/** готовый кусок 64×64: блоки (вид — как в World.dump), сундуки и рассадники, где жидкость потечёт */
export type Tile = { pal: string[], data: Dump['c'][number], bes: [string, Data][], flow: string[], area?: Area };

/** кто считает толщу: сам (Lands) или потоки (pool.ts) */
export type LandSource = { pal: Palette, chunk: (cx: number, cz: number) => Chunk | Promise<Chunk>, spawn: () => [number, number] | Promise<[number, number]> };
/** толща чанка: заливка, материал, туннели. Чанки друг от друга не зависят — считать можно в нескольких потоках */
export class Lands implements LandSource {
  readonly pal: Palette; readonly seed: bigint; private t: Terrain; private k: Carvers; private s: Surface; private climate: Climate | null; private zoom: Zoom;
  private constructor(seed: bigint, t: Terrain, k: Carvers, s: Surface, climate: Climate | null, pal: Palette) { this.seed = seed; this.t = t; this.k = k; this.s = s; this.climate = climate; this.zoom = new Zoom(seed); this.pal = pal; }
  /** gen — версия генерации этого мира */
  static async load(seed: bigint, get: Files, gen = GEN, pal = new Palette()) {
    const table = gen < 2 ? null : climateTable();
    const files: Files = p => get('worldgen/' + p), rules = await loadRules(files), names = table?.biomes ?? [PLAIN], warm = Object.fromEntries(await Promise.all(names.map(async b => { const o = await files(`biome/${b}.json`); return [b, { t: o.temperature, patches: o.temperature_modifier === 'frozen' }] as [string, Warm]; })));
    const t = await Terrain.load(seed, files, [...rules.parts, ...Climate.parts], rules.noises); return new Lands(seed, t, await Carvers.load([PLAIN], get), new Surface(t.density, rules, t.settings, warm, table ? undefined : BARE), table ? new Climate(table) : null, pal);
  }
  /** где появиться: по климату, как в игре; первая версия — ближайшая к началу суша */
  spawn(): [number, number] {
    if (this.climate) { const [x, z] = Climate.spawn(this.t.density, this.t.settings.spawn_target); return [(x >> 4) * 16 + 8, (z >> 4) * 16 + 8]; }
    for (let r = 0; r < 64; r++) for (let a = -r; a <= r; a++) for (const [x, z] of [[a, -r], [a, r], [-r, a], [r, a]]) if (this.t.surface(x * 16 + 8, z * 16 + 8) >= 64) return [x * 16 + 8, z * 16 + 8]; return [8, 8];
  }
  chunk(cx: number, cz: number, step?: (name: string, c: Chunk) => void) {
    const c = new Chunk(cx, cz, this.pal), { t, climate: k } = this; if (k) c.zones = { ids: k.volume(t.density, 6, c.height >> 2, 6, cx * 4 - 1, c.min >> 2, cz * 4 - 1), names: k.biomes, zoom: this.zoom }; step?.('biomes', c);
    const water = t.fill(c); step?.('fill', c); const top = this.s.build(c, t.stone); step?.('surface', c); t.carve(c, this.k.mask(this.seed, cx, cz, () => PLAIN), water, k ? top : undefined); step?.('carve', c); c.freeze(); return c; // ponytail: туннели во всех биомах обычного мира одни и те же
  }
}
/** правки одного украшающего чанка в одном из девяти вокруг: порядок украшения, клетки [место, было, стало] */
type Part = { order: number, from: number, log: number[] }; type Mark = [number, number, number];
type Deco = { parts: Part[], data: [string, Data][], marks: Mark[] }[];
const key = (x: number, z: number) => x + ',' + z;
/** помнит последние n: старое — вон */
class Recent<T> { private m = new Map<string, T>(); private n: number; constructor(n: number) { this.n = n; }
  get(k: string, make: () => T): T { let v = this.m.get(k); if (v !== undefined) this.m.delete(k); else v = make(); this.m.set(k, v); if (v instanceof Promise) v.catch(() => this.m.delete(k)); // не вышло — в следующий раз заново
    if (this.m.size > this.n) this.m.delete(this.m.keys().next().value!); return v; } }

export class Endless {
  private seed: bigint; private pal: Palette; private decor: Decorator; private land: LandSource['chunk']; private rock = new Map<number, boolean>();
  private lands = new Recent<Promise<Chunk>>(320); private decos = new Recent<Deco>(1024); // чанк толщи — 196 КБ
  private constructor(seed: bigint, pal: Palette, decor: Decorator, land: Endless['land'], spawn: Endless['spawn']) { this.spawn = spawn; this.seed = seed; this.pal = pal; this.decor = decor; this.land = land; }
  /** land — кто считает толщу (палитра общая); нет — сами, в этом же потоке */
  /** где появиться: x, z */ readonly spawn: LandSource['spawn'];
  static async load(seed: bigint, get: Files, gen = GEN, land?: LandSource) { land ??= await Lands.load(seed, get, gen); const l = land, table = gen < 2 ? null : climateTable(); return new Endless(seed, l.pal, await Decorator.load(table?.biomes ?? [PLAIN], get, gen < 3 ? UNDER : undefined), (x, z) => l.chunk(x, z), () => l.spawn()); }

  /** порода, поверх которой ложится руда соседа */
  private soft(id: number) { let v = this.rock.get(id); if (v === undefined) this.rock.set(id, v = /^minecraft:(stone|granite|diorite|andesite|tuff|deepslate)\b/.test(this.pal.list[id])); return v; }
  private lean = new Map<number, boolean>(); /** нужна ли опора */ private leans(id: number) { let v = this.lean.get(id); if (v === undefined) this.lean.set(id, v = needsSupport(this.pal.list[id])); return v; }
  /** украсить чанк на чистой толще: запомнить правки и убрать их */
  private decorate(cx: number, cz: number, near: Chunk[]): Deco {
    const cut: number[][] = near.map(() => []), order: number[] = [], marks = near.map(c => c.marks.length); for (const c of near) c.log = [];
    const r = new Region(this.seed, cx, cz, (x, z) => near[(z - cz + 1) * 3 + x - cx + 1]); this.decor.run(r, r.near, p => { order.push(p.step * 10000 + p.index); near.forEach((c, i) => cut[i].push(c.log!.length)); });
    return near.map((c, i) => { const data = [...c.data], log = c.undo(), parts: Part[] = []; let a = 0; cut[i].forEach((b, j) => { if (b > a) parts.push({ order: order[j], from: i, log: log.slice(a, b) }); a = b; }); return { parts, data, marks: c.marks.splice(marks[i]) as Mark[] }; });
  }
  /** кусок (x, z) — номера 64×64, как у World.chunks */
  async tile(x: number, z: number): Promise<Tile> {
    const X = x * TILE - 2, Z = z * TILE - 2, land = await Promise.all(Array.from({ length: SIDE * SIDE }, (_, i) => { const cx = X + i % SIDE, cz = Z + Math.floor(i / SIDE); return this.lands.get(key(cx, cz), () => Promise.resolve(this.land(cx, cz))); }));
    const at = (cx: number, cz: number) => land[(cz - Z) * SIDE + cx - X], around = (cx: number, cz: number) => Array.from({ length: 9 }, (_, i) => at(cx - 1 + i % 3, cz - 1 + Math.floor(i / 3)));
    const deco = (cx: number, cz: number) => this.decos.get(key(cx, cz), () => this.decorate(cx, cz, around(cx, cz)));
    const layers: (Uint16Array | undefined)[] = Array(HEIGHT), bes: Tile['bes'] = [], flow: string[] = [], pal = [''], num = new Map<number, number>([[0, 0], [1, 0]]); let area: Area | undefined;
    for (let cz = z * TILE; cz < (z + 1) * TILE; cz++) for (let cx = x * TILE; cx < (x + 1) * TILE; cx++) {
      const c = at(cx, cz), ids = c.ids.slice(), all = Array.from({ length: 9 }, (_, i) => deco(cx - 1 + i % 3, cz - 1 + Math.floor(i / 3))[8 - i]); // сосед i пишет в нас своей клеткой 8 − i
      const parts = all.flatMap((d, i) => d.parts.map(p => ({ ...p, from: i }))).sort((a, b) => a.order - b.order || a.from - b.from), lost = new Set<number>();
      for (const { log } of parts) for (let i = 0; i < log.length; i += 3) { const q = log[i], v = ids[q]; if (v === log[i + 1] || this.soft(v)) { ids[q] = log[i + 2]; lost.delete(q); } else lost.add(q); }
      // соседи украшали порознь: под растением могло оказаться не то. Без опоры — убрать, снизу вверх (верх высокого уйдёт вслед за низом)
      const loose: number[] = []; for (const p of parts) if (p.order >= 90000) for (let i = 0; i < p.log.length; i += 3) if (ids[p.log[i]] === p.log[i + 2] && this.leans(p.log[i + 2])) loose.push(p.log[i]);
      if (loose.length) { const done = new Chunk(cx, cz, this.pal, c.min, c.height, ids), near = around(cx, cz); near[4] = done; const r = new Region(this.seed, cx, cz, (x, z) => near[(z - cz + 1) * 3 + x - cx + 1]); // у соседей — земля без украшений: сбоку растения держатся только за неё
        for (const q of loose.sort((a, b) => a - b)) { const s = this.pal.list[ids[q]], x = cx * 16 + (q & 15), y = (q >> 8) + c.min, z = cz * 16 + (q >> 4 & 15); if (ids[q] && !holds(r, s, x, y, z)) ids[q] = /waterlogged=true|seagrass|kelp/.test(s) ? this.pal.id('minecraft:water[level=0]') : 0; } }
      for (const d of all) for (const [k, v] of d.data) { const [a, b, e] = k.split(',').map(Number); if (!lost.has(c.index(a, b, e)) && /:(chest|spawner)\b/.test(this.pal.list[ids[c.index(a, b, e)]])) bes.push([k, v]); }
      const wet = new Set<string>(); for (const m of [...c.marks, ...all.flatMap(d => d.marks)]) if (/^minecraft:(water|lava)\b/.test(this.pal.list[ids[c.index(...m)]])) wet.add(m.join()); flow.push(...wet);
      if (c.zones) { area ??= { ids: new Uint8Array((HEIGHT >> 2) * 256), names: c.zones.names }; const n = HEIGHT >> 2, a = (cx - x * TILE) * 4, b = (cz - z * TILE) * 4; for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) for (let h = 0; h < n; h++) area.ids[h << 8 | b + p << 4 | a + q] = c.zones.ids[((p + 1) * 6 + q + 1) * n + h]; }
      const ox = (cx - x * TILE) * 16, oz = (cz - z * TILE) * 16;
      for (let h = 0; h < HEIGHT; h++) { let l = layers[h]; for (let i = 0; i < 256; i++) { const v = ids[h << 8 | i]; if (v < 2) continue; let n = num.get(v); if (n === undefined) num.set(v, n = pal.push(this.pal.list[v]) - 1); if (!l) l = layers[h] = new Uint16Array(CH * CH); l[(oz + (i >> 4)) << 6 | ox + (i & 15)] = n; } }
    }
    return { pal, data: [x, z, layers.flatMap((l, h) => l ? [[h + MIN_Y, runs(l)]] : [])] as unknown as Tile['data'], bes, flow, ...area && { area } };
  }
}
