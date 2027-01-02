// Типы мира (plan.ts): большие биомы, расширенный, один биом — чанки целиком и места построек против записи игры; суперплоские заготовки — украшения и места построек
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, CLASSIC, flatOf, flatText } from '../src/core/world/flat.ts';
import type { WorldOpts } from '../src/core/world/opts.ts';
import { climateTable } from '../src/core/worldgen/climateTable.ts';
import { Chunk, Region } from '../src/core/worldgen/chunk.ts';
import { Endless, Lands } from '../src/core/worldgen/endless.ts';
import { Decorator } from '../src/core/worldgen/features.ts';
import { landFor } from '../src/core/worldgen/flat.ts';
import { Places } from '../src/core/worldgen/places.ts';
import { orderOf } from '../src/core/worldgen/plan.ts';
import { D, gameFile, placedOf, read, samePlaces, sums } from './worldgenData.ts';

const plain = (o: any) => JSON.parse(JSON.stringify(o)), flat = (n: string): WorldOpts => ({ type: 'flat', flat: PRESETS.find(p => p[0] === n)![2] });
const KINDS: [string, WorldOpts][] = [['large', { type: 'large_biomes' }], ['amplified', { type: 'amplified' }], ['single', { type: 'single_biome', biome: 'dark_forest' }]];
for (const [name, opts] of KINDS) test('чанки целиком — как в игре: ' + name, async () => {
  const g = read(new URL(`real-${name}.json`, D)), seed = BigInt(g.seed), l = await Lands.load(seed, gameFile, undefined, undefined, 'overworld', opts), one = opts.biome, dec = await Decorator.load(one ? [one] : climateTable().biomes, gameFile, undefined, undefined, one ? orderOf(await gameFile(`worldgen/biome/${one}.json`)) : undefined);
  const bad: string[] = [], all = new Map<string, Chunk>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = all.get(k); if (!c) all.set(k, c = l.chunk(x, z)); return c; };
  for (const rec of g.chunks) { const [x, z] = rec.chunk; l.chunk(x, z, undefined, (s, c) => { if (s !== 'biomes' && JSON.stringify(plain(sums(c)).layers) !== JSON.stringify(rec[s].layers)) bad.push(`${x},${z} ${s}`); }); }
  for (const { chunk: [cx, cz], placed } of g.chunks) { const w = new Region(seed, cx, cz, chunk), got = new Map(placedOf(dec, w, [...w.near], l.pal, chunk).map(q => [q[0], q])); for (const q of placed) if (JSON.stringify(got.get(q[0]) ?? [q[0], q[1], q[2], 0, 0]) !== JSON.stringify(q)) bad.push(`${cx},${cz} ${JSON.stringify(got.get(q[0]))} — в игре ${JSON.stringify(q)}`); }
  assert.deepEqual(bad, []);
});
for (const n of ['desert', 'overworld', 'tunnelers_dream']) test('украшения суперплоского — как в игре: ' + n, async () => {
  const g = read(new URL(`flat-${n}.json`, D)), seed = BigInt(g.seed), opts = flat(n), { biome } = opts.flat!, l = await landFor(seed, gameFile, undefined, 'overworld', opts), dec = await Decorator.load([biome], gameFile, undefined, undefined, orderOf(await gameFile(`worldgen/biome/${biome}.json`), opts.flat)); dec.low = 0;
  const all = new Map<string, Chunk>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = all.get(k); if (!c) all.set(k, c = l.chunk(x, z) as Chunk); return c; };
  const bad: string[] = []; for (const { chunk: [cx, cz], placed } of g.chunks) { const got = placedOf(dec, new Region(seed, cx, cz, chunk), [biome], l.pal, chunk); assert.deepEqual(got.map(q => q.slice(0, 3)), placed.map((q: any) => q.slice(0, 3))); got.forEach((q, i) => { if (q.join() !== placed[i].join()) bad.push(`${cx},${cz} ${q} — в игре ${placed[i]}`); }); } assert.deepEqual(bad, []);
});
const PLACES: [string, WorldOpts][] = [...KINDS.slice(0, 2), ['single', { type: 'single_biome', biome: 'desert' }], ['flat', flat('classic_flat')], ...['desert', 'overworld', 'water_world', 'tunnelers_dream'].map(n => ['flat-' + n, flat(n)] as [string, WorldOpts])];
for (const [name, opts] of PLACES) test('места построек — как в игре: ' + name, async () => {
  const g = read(new URL(`places-${name}.json`, D)), sc = read(new URL(`./worldgen/places-${name}.json`, import.meta.url)); for (const [seed, list] of Object.entries(g.seeds) as [string, any[][]][]) await samePlaces(await Places.load(BigInt(seed), gameFile, undefined, 'overworld', opts), list, sc.radius, name + ' ' + seed);
});
test('без построек их нет; бонусный сундук — один, с припасами; «Пустота» — только площадка', async () => {
  const w = await Endless.load(5n, gameFile, undefined, undefined, { structures: false, bonus: true }), [x, z] = await w.spawn(); for (let i = -40; i < 40; i++) for (let j = -40; j < 40; j++) assert.equal((await (w as any).places.at(i, j)).length, 0);
  const t = await w.tile(x >> 6, z >> 6), gifts = t.bes.filter(([, d]) => d.LootTable === 'chests/spawn_bonus_chest'); assert.equal(gifts.length, 1); assert.ok(t.pal.includes('minecraft:torch')); const [a, , b] = gifts[0][0].split(',').map(Number); assert.ok(a >> 4 === x >> 4 && b >> 4 === z >> 4);
  const v = await (await Endless.load(5n, gameFile, undefined, undefined, flat('the_void'))).tile(0, 0); assert.deepEqual(v.pal.filter(Boolean).sort(), ['minecraft:cobblestone', 'minecraft:stone']);
});
test('строка заготовки: туда и обратно, ошибки — как в игре', () => {
  const B = climateTable().biomes, known = (n: string) => n !== 'нет'; for (const [, , f] of PRESETS) assert.deepEqual(flatOf(flatText(f), f, [...B, 'the_void'], known), f);
  const f = PRESETS[3][2]; assert.deepEqual(flatOf('3*stone,нет;desert', f, B, known), CLASSIC); assert.equal(flatOf('stone;nowhere', f, B, known).biome, 'plains'); assert.deepEqual(flatOf('300*stone,200*dirt,glass;desert', f, B, known).layers, [['stone', 300], ['dirt', 84]]); assert.equal(flatOf('stone', f, B, known).lakes, true);
});
