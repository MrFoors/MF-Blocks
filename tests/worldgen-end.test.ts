// Земля Края против записи игры (real-end.json): острова, биомы по расстоянию, малые острова, хорус. И столбы с площадкой; портал и врата ставит бой с драконом
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { EndTerrain } from '../src/core/structure/endTerrain.ts';
import { Region, type Chunk } from '../src/core/worldgen/chunk.ts';
import { END } from '../src/core/worldgen/end.ts';
import { Endless, Lands } from '../src/core/worldgen/endless.ts';
import { Decorator } from '../src/core/worldgen/features.ts';
import { ORDER_END } from '../src/core/worldgen/gen/order.ts';
import { Places } from '../src/core/worldgen/places.ts';
import { D, gameFile, placedOf, read, sameBuilds, samePlaces, sums } from './worldgenData.ts';

const file = new URL('real-end.json', D), file2 = new URL('real-end-more.json', D), file3 = new URL('real-end-gate.json', D), plain = (o: any) => JSON.parse(JSON.stringify(o)), OURS = /end_island_decorated|chorus_plant|end_gateway_return|end_spike|end_platform/;
test('чанки Края — как в игре', { skip: !existsSync(file) || !existsSync(file2) || !existsSync(file3) }, async t => {
  const g = read(file); g.chunks.push(...read(file2).chunks, ...read(file3).chunks); let l: Lands; try { l = await Lands.load(BigInt(g.seed), gameFile, undefined, undefined, 'the_end'); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const diff: string[] = []; let solid = 0, planted = 0;
  for (const rec of g.chunks) { const [x, z] = rec.chunk; l.chunk(x, z, undefined, (s, c) => {
    if (s === 'biomes') { const n: Record<string, number> = {}; for (let b = 1; b < 5; b++) for (let a = 1; a < 5; a++) { const k = c.zones!.names[c.zones!.ids[(b * 6 + a) * 64]]; n[k] = (n[k] ?? 0) + 64; } if (JSON.stringify(Object.entries(n).sort()) !== JSON.stringify(Object.entries(rec.biomes.count).sort())) diff.push(`${x},${z} биомы ${JSON.stringify(n)} — в игре ${JSON.stringify(rec.biomes.count)}`); return; }
    const o = plain(sums(c)); if (s === 'fill') solid += o.count['minecraft:end_stone'] ?? 0; try { assert.deepEqual(o, rec[s]); } catch { diff.push(`${x},${z} ${s}: ${JSON.stringify(o.count)} — ${JSON.stringify(rec[s].count)}`); } }); }
  const dec = await Decorator.load(END, gameFile, ['end_island', 'chorus_plant', 'end_gateway', 'end_spike', 'end_platform'], [], ORDER_END), all = new Map<string, Chunk>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = all.get(k); if (!c) all.set(k, c = l.chunk(x, z)); return c; };
  for (const { chunk: [cx, cz], placed } of g.chunks) { const w = new Region(BigInt(g.seed), cx, cz, chunk), got = placedOf(dec, w, [...w.near], l.pal, chunk), want = placed.filter((q: any) => OURS.test(q[0])); planted += want.reduce((n: number, q: any) => n + q[3], 0);
    if (JSON.stringify(got) !== JSON.stringify(want)) diff.push(`${cx},${cz} ${JSON.stringify(got)} — в игре ${JSON.stringify(want)}`); }
  assert.deepEqual(diff, []); assert.equal(g.chunks.filter((c: any) => c.placed.some((q: any) => /gateway/.test(q[0]) && q[3])).length, 3, 'врата'); assert.ok(solid > 1000 && planted > 50, `камня ${solid}, украшений ${planted}`);
});
test('главный остров — тот же, что у боя с драконом; пустой кусок; потоки', async t => {
  let e: Endless, l: Lands; try { e = await Endless.load(5n, gameFile, undefined, undefined, undefined, 'the_end'); l = await Lands.load(5n, gameFile, undefined, undefined, 'the_end'); } catch (x) { console.error(String(x)); return t.skip('нет сети'); }
  const isle = new EndTerrain(5n), was = new Set<string>(), now = new Set<string>(); for (const x of [0, 8]) for (const z of [0, 8]) isle.cell(x, z, (a, b, c) => was.add([a, b, c].join())); const c = l.chunk(0, 0); for (let i = 0; i < c.ids.length; i++) if (c.ids[i] > 1) now.add([i & 15, i >> 8, i >> 4 & 15].join());
  assert.deepEqual([...now].sort(), [...was].sort()); const q = await e.tile(8, 8); assert.equal((q.data[2] as unknown as unknown[]).length, 0); assert.ok(q.area!.names.includes('the_end'));
});
const homes = new URL('end-places.json', D), far = new URL('end-far.json', D);
test('города Края — как в игре: где стоят, из чего собраны, каждая клетка, сундуки, шалкеры, элитры', { skip: !existsSync(homes) || !existsSync(far) }, async t => {
  const g = read(homes), seed = BigInt(g.seed); let l: Lands, all: [string, Places][]; try { l = await Lands.load(seed, gameFile, undefined, undefined, 'the_end'); all = await Promise.all(Object.keys(g.seeds).map(async (s): Promise<[string, Places]> => [s, await Places.load(BigInt(s), gameFile, undefined, 'the_end')])); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  for (const [s, p] of all) await samePlaces(p, g.seeds[s], 170, s);
  await sameBuilds(t, [...g.builds, ...read(far).builds], seed, l, all.find(a => a[0] === g.seed)![1]);
});

import { rift, tallest } from '../src/core/worldgen/rift.ts';
const gates = new URL('end-gates.json', D);
/** место игрока у вторых врат по созданной земле */
const spotAt = async ([x, y, z]: number[], tile: (x: number, z: number) => Promise<any>) => { const t = new Map<string, any>(); for (const a of [-5, 5]) for (const b of [-5, 5]) { const k = (x + a >> 6) + ',' + (z + b >> 6); t.set(k, t.get(k) ?? await tile(x + a >> 6, z + b >> 6)); }
  const rows = new Map<any, string[]>(), p = tallest((a, h, b) => { const q = t.get((a >> 6) + ',' + (b >> 6)), r = q.data[2].find((l: any) => l[0] === h); if (!r) return null; let l = rows.get(r); if (!l) { l = []; for (let j = 0; j < r[1].length; j += 2) for (let i = 0; i < r[1][j]; i++) l.push(q.pal[r[1][j + 1]]); rows.set(r, l); } return l[(b & 63) << 6 | a & 63] || null; }, [x, y + 2, z], 5, false); return [p[0] + .5, p[1] + 1, p[2] + .5]; };
test('врата главного острова: вторые врата и место для игрока — как в игре', { skip: !existsSync(gates) }, async t => {
  const g = read(gates); let e: Endless; try { e = await Endless.load(BigInt(g.seed), gameFile, undefined, undefined, undefined, 'the_end'); } catch (x) { console.error(String(x)); return t.skip('нет сети'); } const known = new Map<string, any>(), tile = async (x: number, z: number) => { const k = x + ',' + z; if (!known.has(k)) known.set(k, await e.tile(x, z)); return known.get(k); }; let made = 0; const far: string[] = [];
  for (const q of g.gates) { const r = await rift(q.gate, tile); assert.deepEqual(r.exit, q.exit, 'от ' + q.gate); if (r.cells.length) made++; else { const at = await spotAt(r.exit, tile); if (at.join() !== q.to.join()) { far.push(`${q.exit}: ${at} — в игре ${q.to}`); } } assert.deepEqual(q.back, q.gate); } // хорус на границе чанков зависит от того, какой чанк игра украсила раньше, а по нему тоже можно стоять — у одних врат место другое
  assert.ok(far.length <= 1, far.join('\n')); console.log('новых островов', made, 'из', g.gates.length);
});
