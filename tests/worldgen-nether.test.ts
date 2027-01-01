// Земля Незера против записи игры (real-nether.json): толща и лава, биомы, бедрок с поверхностью, туннели — каждый шаг, каждая клетка; потом все украшения подряд
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { Endless, Lands } from '../src/core/worldgen/endless.ts';
import { Pool, serve } from '../src/core/worldgen/pool.ts';
import { Region, type Chunk } from '../src/core/worldgen/chunk.ts';
import { HELL } from '../src/core/worldgen/dims.ts';
import { Decorator } from '../src/core/worldgen/features.ts';
import { ORDER_NETHER } from '../src/core/worldgen/gen/order.ts';
import { Places } from '../src/core/worldgen/places.ts';
import { D, gameFile, placedOf, read, sameBuilds, samePlaces, sums } from './worldgenData.ts';

const file = new URL('real-nether.json', D), plain = (o: any) => JSON.parse(JSON.stringify(o));
test('чанки Незера — как в игре', { skip: !existsSync(file) }, async t => {
  const g = read(file); let l: Lands; try { l = await Lands.load(BigInt(g.seed), gameFile, undefined, undefined, 'the_nether'); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const diff: string[] = []; let ms = 0;
  for (const rec of g.chunks) { const [x, z] = rec.chunk, t0 = performance.now(); l.chunk(x, z); ms += performance.now() - t0; // второй раз — со сверкой
    l.chunk(x, z, undefined, (s, c) => { if (s === 'biomes') { const n: Record<string, number> = {}; for (let b = 1; b < 5; b++) for (let a = 1; a < 5; a++) { const k = c.zones!.names[c.zones!.ids[(b * 6 + a) * 64]]; n[k] = (n[k] ?? 0) + 64; } const was = rec.biomes.count; if (JSON.stringify(Object.entries(n).sort()) !== JSON.stringify(Object.entries(was).sort())) diff.push(`${x},${z} биомы ${JSON.stringify(n)} — в игре ${JSON.stringify(was)}`); return; }
      const o = plain(sums(c)); try { assert.deepEqual(o, rec[s]); } catch { diff.push(`${x},${z} ${s}: слои ${Object.keys({ ...o.layers, ...rec[s].layers }).filter(y => String(o.layers[y]) !== String(rec[s].layers[y])).slice(0, 8)} ${JSON.stringify(o.count)} — ${JSON.stringify(rec[s].count)}`); } }); }
  const dec = await Decorator.load(HELL, gameFile, undefined, [], ORDER_NETHER), all = new Map<string, Chunk>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = all.get(k); if (!c) all.set(k, c = l.chunk(x, z)); return c; };
  for (const { chunk: [cx, cz], placed } of g.chunks) { const w = new Region(BigInt(g.seed), cx, cz, chunk), got = new Map(placedOf(dec, w, [...w.near], l.pal, chunk).map((q: any) => [q[0], q]));
    for (const q of placed) { const o = got.get(q[0]); if (JSON.stringify(o) !== JSON.stringify(q)) diff.push(`${cx},${cz} ${JSON.stringify(o)} — в игре ${JSON.stringify(q)}`); got.delete(q[0]); } for (const q of got.values()) diff.push(`${cx},${cz} лишнее ${JSON.stringify(q)}`); }
  assert.deepEqual(diff, []); console.log(`# чанков ${g.chunks.length}, ${Math.round(ms / g.chunks.length)} мс на чанк`);
});
test('кусок Незера: бедрок снизу и сверху, лава, биомы на всю высоту мира', async t => {
  let e: Endless; try { e = await Endless.load(1n, gameFile, undefined, undefined, undefined, 'the_nether'); } catch (x) { console.error(String(x)); return t.skip('нет сети'); }
  const q = await e.tile(-1, 2), ys = (q.data[2] as unknown as [number, unknown][]).map(l => l[0]); assert.equal(Math.min(...ys), 0); assert.ok(Math.max(...ys) >= 127 && Math.max(...ys) < 132, 'выше бедрока — только грибы'); assert.equal(q.area!.ids.length, 64 * 256); assert.ok(q.pal.includes('minecraft:lava[level=0]') && q.pal.includes('minecraft:netherrack') && !/minecraft:(water|stone|deepslate|grass_block)\b/.test(q.pal.join()), q.pal.join());
  // то же через потоки: пул и его сторона знают, какое это измерение
  const work = serve(1n, gameFile, 99, 'the_nether'), pool: Pool = new Pool(1n, [m => void work(m).then(([r]) => pool.got(0, r))], 'the_nether'), e2 = await Endless.load(1n, gameFile, undefined, pool, undefined, 'the_nether'), q2 = await e2.tile(-1, 2); assert.deepEqual(q2, q);
});
const homes = new URL('nether-places.json', D), more = new URL('nether-far.json', D);
test('постройки Незера — как в игре: где стоят, из чего собраны, каждая клетка, земля под окаменелостями', { skip: !existsSync(homes) || !existsSync(more) }, async t => {
  const g = read(homes), seed = BigInt(g.seed); let l: Lands, all: [string, Places][]; try { l = await Lands.load(seed, gameFile, undefined, undefined, 'the_nether'); all = await Promise.all(Object.keys(g.seeds).map(async (s): Promise<[string, Places]> => [s, await Places.load(BigInt(s), gameFile, undefined, 'the_nether')])); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  for (const [s, p] of all) await samePlaces(p, g.seeds[s], 70, s);
  await sameBuilds(t, [...g.builds, ...read(more).builds], seed, l, all.find(a => a[0] === g.seed)![1]);
});
