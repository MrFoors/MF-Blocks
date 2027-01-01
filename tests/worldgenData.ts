// Данные игры для сверок генерации. В репозитории их нет: скачать оттуда же, откуда берёт сайт, и держать во временной папке
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { test, type TestContext } from 'node:test';
import { setBlocks } from '../src/core/world/blocks.ts';
import { Chunk, Palette, Region } from '../src/core/worldgen/chunk.ts';
import { Decorator } from '../src/core/worldgen/features.ts';
import { zoomSeed } from '../src/core/worldgen/random.ts';
import { Zoom } from '../src/core/worldgen/zoom.ts';
import { state } from '../src/core/structure/site.ts';
import { chest } from '../src/core/structure/chest.ts';
import { Site, place } from '../src/core/structure/list.ts';
import { around, landOf, split } from '../src/core/worldgen/built.ts';
import type { Lands } from '../src/core/worldgen/endless.ts';
import type { Places } from '../src/core/worldgen/places.ts';
import { load } from '../tools/gamedata.ts';

const saved = async (path: string) => {
  const dir = join(tmpdir(), 'mf-blocks-26.3-data'), f = join(dir, path.replaceAll('/', '_'));
  if (!existsSync(f)) { const r = await fetch('https://raw.githubusercontent.com/misode/mcmeta/26.3-data/data/minecraft/' + path); if (!r.ok) throw new Error(path + ' ' + r.status); mkdirSync(dir, { recursive: true }); writeFileSync(f, Buffer.from(await r.arrayBuffer())); }
  return readFileSync(f);
};
/** любой файл игры: json — разобранный, шаблон — байтами */
export const gameFile = async (path: string): Promise<any> => { const b = await saved(path); return path.endsWith('.json') ? JSON.parse(b.toString()) : new Uint8Array(b).buffer; };

const g0 = load(new URL('..', import.meta.url).pathname), B: Parameters<typeof setBlocks>[0] = {}; // свойства блоков — из данных игры
for (const b of g0.blocks) B[b.name.slice(10)] = { props: b.props || {}, def: Object.fromEntries((g0.states.props[b.default] || '').split(',').filter(Boolean).map((p: string) => p.split('='))) };
setBlocks(B, Object.keys(B), 5000);
export const D = new URL('../data/game/26.3/worldgen/', import.meta.url), S = new URL('./worldgen/', import.meta.url), read = (u: URL) => JSON.parse(readFileSync(u, 'utf8'));
const mod = (a: number, b: number) => (a % b + b) % b, bare = (s: string) => s.replace('minecraft:', '');

/** земля сцены — как у записывателя (WorldgenDump): слои, ступеньки, ходы вдоль z */
export function land(sc: any, cx: number, cz: number, pal: Palette) {
  const c = new Chunk(cx, cz, pal), col: number[] = sc.ground.flatMap(([s, n]: [string, number]) => Array(n).fill(pal.id(state(bare(s))))), low = sc.ground[0][1];
  for (let x = cx * 16; x < cx * 16 + 16; x++) for (let z = cz * 16; z < cz * 16 + 16; z++) { const up = sc.steps ? mod(Math.floor(x / sc.steps[0]) + Math.floor(z / sc.steps[1]), 4) : 0;
    for (let i = 0; i < col.length + up; i++) { const y = c.min + i, b = sc.burrows; if (b && i > 0 && mod(x, b[0]) < b[2] && mod(y, b[1]) < b[2]) continue; c.ids[c.index(x, y, z)] = col[i < low ? i : Math.max(low - 1, i - up)]; } }
  c.freeze(); return c;
}
export class Land extends Region {
  zoom: Zoom; list: string[]; constructor(seed: bigint, cx: number, cz: number, chunk: (x: number, z: number) => Chunk, list: string[]) { super(seed, cx, cz, chunk); this.zoom = new Zoom(seed); this.list = list; }
  quart = (x: number, y: number, z: number) => { y = Math.max(-16, Math.min(79, y)); return this.list[mod(Math.floor(x / 3) + Math.floor(y / 4) + Math.floor(z / 3), this.list.length)]; };
  override biome(x: number, y: number, z: number) { return this.zoom.biome(x, y, z, this.quart); }
}

const items = (l: any[]) => l.map(i => [Number(i.Slot), i.id, Number(i.count ?? 1), i.components ?? {}]).sort((a, b) => a[0] - b[0]);
/** украсить чанк и записать, как записыватель: каждое украшение — [имя, шаг, номер, сколько клеток поменяло, их сумма] */
export function placedOf(dec: Decorator, w: Region, near: string[], pal: Palette, chunk: (x: number, z: number) => Chunk) {
  const { cx, cz } = w, got: any[] = [], around = () => { const m = new Map<string, Uint16Array>(); for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) m.set(x + ',' + z, chunk(x, z).ids.slice()); return m; }; let last = around();
  dec.run(w, near, p => { const now = around(); let n = 0; const text: string[] = []; for (const [k, b] of now) { const a = last.get(k)!; for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) { n++; text.push(`${k},${i},${pal.list[b[i]] || 'minecraft:air'};`); } } got.push(['minecraft:' + p.name, p.step, p.index, n, crc32(text.join(''))]); last = now; });
  return got;
}
/** оставить только украшения, которые есть в записи: сцена деревьев не ставит травы */
export function recorded(dec: Decorator, g: any) { const has = new Set(g.chunks.flatMap((c: any) => c.placed.map((q: any) => bare(q[0])))), d = dec as unknown as { list: { name: string }[] }; d.list = d.list.filter(p => has.has(p.name)); }
/** у деревьев жидкость не сверяем: игра ещё будит стоячую воду вокруг корней и мокрой листвы, а течь ей некуда.
 *  сцены prefix-* против записи игры: каждое украшение отдельно, каждый слой, сундуки и рассадники, жидкость */
export function compare(prefix: string, kinds?: string[]) {
  for (const file of readdirSync(S).filter(f => f.startsWith(prefix + '-')).sort()) test('как в игре: ' + file.replace('.json', ''), async t => {
    const sc = read(new URL(file, S)), g = read(new URL(file, D)), seed = BigInt(g.seed), list: string[] = sc.biomes.map(bare); assert.equal(zoomSeed(seed), BigInt(g.zoom));
    let dec: Decorator; try { dec = await Decorator.load(list, gameFile, kinds); if (!kinds) recorded(dec, g); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
    const pal = new Palette(), chunks = new Map<string, Chunk>(), was = new Map<string, Uint16Array>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = chunks.get(k); if (!c) { chunks.set(k, c = land(sc, x, z, pal)); was.set(k, c.ids.slice()); } return c; };
    for (const { chunk: [cx, cz], near, placed } of g.chunks) { const w = new Land(seed, cx, cz, chunk, list), got = placedOf(dec, w, near.map(bare), pal, chunk);
      assert.deepEqual(got, placed, 'каждое украшение по отдельности'); }
    const layers: any = {}, count: Record<string, number> = {}; for (const [k, c] of chunks) { const a = was.get(k)!, l: any = layers[k] = {}; for (let y = 0; y < c.height; y++) { let n = 0, s = ''; for (let i = 0; i < 256; i++) { const v = c.ids[y << 8 | i]; if (v !== a[y << 8 | i]) { n++; const name = pal.list[v] || 'minecraft:air'; s += i + ',' + name + ';'; count[name] = (count[name] ?? 0) + 1; } } if (n) l[c.min + y] = [n, crc32(s)]; } }
    assert.deepEqual(count, { ...g.count }); const touched = (o: any) => Object.fromEntries(Object.entries(o).filter(([, l]) => Object.keys(l as object).length)); assert.deepEqual(touched(layers), touched(g.layers), 'каждая клетка'); // нетронутые чанки между выбранными запись тоже перечисляет
    const data: any = {}, flow = new Set<string>(); for (const c of chunks.values()) { for (const [k, { id, LootTable, LootTableSeed, spawn }] of c.data) data[k] = { id, ...LootTable && { LootTable: 'minecraft:' + LootTable, LootTableSeed, items: items(chest(await gameFile(`loot_table/${LootTable}.json`), BigInt(LootTableSeed!))) }, ...spawn && { mob: 'minecraft:' + spawn } }; for (const m of c.marks) flow.add(m.join()); }
    for (const d of Object.values(g.data ?? {}) as any[]) if (d.items) d.items = items(d.items.map((i: any) => ({ Slot: i.slot, ...i.item })));
    assert.deepEqual(data, g.data ?? {}, 'сундуки и рассадники'); const wet = [...flow].sort(); if (prefix !== 'trees') assert.deepEqual(wet.length ? [wet.length, crc32(wet.join(';') + ';')] : null, g.flow ?? null, 'куда потечёт жидкость');
  });
}

/** чанк в том же виде, что в записи настоящего (real-*.json, шаги fill, material, veins, carve): счёт блоков, суммы непустых слоёв, где потечёт жидкость */
export function sums(c: Chunk) {
  const count: Record<string, number> = {}, layers: Record<string, [number, number]> = {}, flow = [...new Set(c.marks.map(m => m.join()))].sort();
  for (let y = 0; y < c.height; y++) { let n = 0, s = ''; for (let i = 0; i < 256; i++) { const v = c.ids[y << 8 | i]; if (!v) continue; const name = c.pal.list[v]; n++; s += i + ',' + name + ';'; count[name] = (count[name] ?? 0) + 1; } if (n) layers[c.min + y] = [n, crc32(s)]; }
  return { count, ...flow.length && { flow: [flow.length, crc32(flow.join(';') + ';')] }, layers };
}
/** места построек в круге R чанков — против записи: вид, чанк, коробка, части */
export async function samePlaces(p: Places, list: any[][], R: number, seed: string) {
  const want = list.map(l => JSON.stringify(l)).sort(), got: string[] = [], t0 = performance.now();
  for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) for (const s of await p.at(x, z)) got.push(JSON.stringify([s.kind, x, z, s.box, s.pieces.length, crc32(s.pieces.map(q => `[${q.box.join(',')}];`).join(''))]));
  got.sort(); console.log(`${seed}: ${got.length} построек, ${Math.round(performance.now() - t0)} мс`);
  const w = new Set(want), h = new Set(got), miss = want.filter(x => !h.has(x)), extra = got.filter(x => !w.has(x)); if (miss.length + extra.length) console.log('нет', miss.length, miss.slice(0, 12), '\nлишние', extra.length, extra.slice(0, 12));
  assert.deepEqual(got, want);
}
/** поставленные постройки — против записи: земля под ними, блоки, сундуки, жильцы */
export async function sameBuilds(t: TestContext, builds: any[], seed: bigint, l: Lands, p: Places) {
  const full = (s: string) => s.replace(/\[(.*)\]/, (_, q) => '[' + q.split(',').sort().join(',') + ']');
  for (const b of builds) await t.test(b.kind + ' ' + b.chunk, async () => {
    const s = (await p.at(b.chunk[0], b.chunk[1])).find(s => s.kind === b.kind)!, alone: Places = Object.create(p, { over: { value: async () => b.ground ? [s] : [] } }), lands = new Map<string, Chunk>(), // земля — только под эту постройку, как в записи
      get = async (x: number, z: number) => { const k = x + ',' + z; let c = lands.get(k); if (!c) lands.set(k, c = l.chunk(x, z, await alone.beard(x, z))); return c; }, [x0, , z0, x1, , z1] = s.box.map(v => v >> 4), ground = await around(get, x0 - 1, z0 - 1, x1 + 1, z1 + 1), w = new Site(landOf(p, ground)), parts = s.again();
    let fitted = 0; for (const [k, want] of Object.entries(b.ground ?? {}) as [string, number[]][]) { const [x, z] = k.split(',').map(Number), c = await get(x, z), names = c.pal.list.map(s => full(s || 'minecraft:air')); if (!await alone.beard(x, z)) continue; fitted++; // за краем подгонки — обычная земля, её сверяет worldgen-biomes
      for (let h = 0; h < c.height / 16; h++) assert.equal(crc32(Array.from(c.ids.subarray(h * 4096, (h + 1) * 4096), v => names[v] + ';').join('')), want[h], `земля чанка ${k}, слои от ${h * 16 + c.min}`); } if (b.ground) assert.ok(fitted > 4, `подогнано чанков ${fitted}`);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) for (const _ of place(b.kind, seed, parts, w, [x, z])); // без подгонки под соседей: в записи её нет
    const cells = new Map<string, [number, string][]>(), count: Record<string, number> = {}, data: any[] = [], mobs: any[] = [];
    for (const [cx, q] of split(s, w)) for (const [x, y, z, st] of q.cells) { const c = ground.get(cx)!, was = c.pal.list[c.idAt(x, y, z)] || 'minecraft:air', now = full(st ?? 'minecraft:air'); if (full(was) === now) continue; count[now] = (count[now] ?? 0) + 1; const k = cx + '|' + y, a = cells.get(k); const e: [number, string] = [(z & 15) << 4 | x & 15, now]; if (a) a.push(e); else cells.set(k, [e]); }
    const layers: any = {}; for (const [k, a] of cells) { const [c, y] = k.split('|'); (layers[c] ??= {})[y] = [a.length, crc32(a.sort((a, b) => a[0] - b[0]).map(e => e.join() + ';').join(''))]; }
    assert.deepEqual(count, b.count, 'сколько каких блоков'); assert.deepEqual(layers, b.layers, 'каждая клетка');
    for (const [k, d] of w.data) data.push([k, d.id.replace('minecraft:', ''), d.LootTable ? 'minecraft:' + d.LootTable : '', d.LootTableSeed ?? '0']); for (const m of w.mobs) mobs.push([m.type.replace(/^(minecraft:)?/, 'minecraft:'), m.x, m.y, m.z, m.loot ? 'minecraft:' + m.loot.table : '', m.loot?.seed ?? '0']);
    assert.deepEqual(data.filter(d => d[2]).sort(), b.data.filter((d: any) => d[2]).sort(), 'сундуки'); const once = (l: any[]) => l.sort().filter((m, i) => !i || m[0] !== 'minecraft:allay' || m.join() !== l[i - 1].join()); assert.deepEqual(once(mobs), once(b.mobs), 'жильцы'); // число тихонь — из случайного мира
  });
}
