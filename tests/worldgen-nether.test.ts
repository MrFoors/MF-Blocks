// Земля Незера против записи игры (real-nether.json): толща и лава, биомы, бедрок с поверхностью, туннели — каждый шаг, каждая клетка
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { Endless, Lands } from '../src/core/worldgen/endless.ts';
import { Pool, serve } from '../src/core/worldgen/pool.ts';
import { D, gameFile, read, sums } from './worldgenData.ts';

const file = new URL('real-nether.json', D), plain = (o: any) => JSON.parse(JSON.stringify(o));
test('чанки Незера — как в игре', { skip: !existsSync(file) }, async t => {
  const g = read(file); let l: Lands; try { l = await Lands.load(BigInt(g.seed), gameFile, undefined, undefined, 'the_nether'); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const diff: string[] = []; let ms = 0;
  for (const rec of g.chunks) { const [x, z] = rec.chunk, t0 = performance.now(); l.chunk(x, z); ms += performance.now() - t0; // второй раз — со сверкой
    l.chunk(x, z, undefined, (s, c) => { if (s === 'biomes') { const n: Record<string, number> = {}; for (let b = 1; b < 5; b++) for (let a = 1; a < 5; a++) { const k = c.zones!.names[c.zones!.ids[(b * 6 + a) * 32]]; n[k] = (n[k] ?? 0) + 64; } const was = rec.biomes.count; if (JSON.stringify(Object.entries(n).sort()) !== JSON.stringify(Object.entries(was).sort())) diff.push(`${x},${z} биомы ${JSON.stringify(n)} — в игре ${JSON.stringify(was)}`); return; }
      const o = plain(sums(c)); try { assert.deepEqual(o, rec[s]); } catch { diff.push(`${x},${z} ${s}: слои ${Object.keys({ ...o.layers, ...rec[s].layers }).filter(y => String(o.layers[y]) !== String(rec[s].layers[y])).slice(0, 8)} ${JSON.stringify(o.count)} — ${JSON.stringify(rec[s].count)}`); } }); }
  assert.deepEqual(diff, []); console.log(`# чанков ${g.chunks.length}, ${Math.round(ms / g.chunks.length)} мс на чанк`);
});
test('кусок Незера: бедрок снизу и сверху, лава, биомы на всю высоту мира', async t => {
  let e: Endless; try { e = await Endless.load(1n, gameFile, undefined, undefined, undefined, 'the_nether'); } catch (x) { console.error(String(x)); return t.skip('нет сети'); }
  const q = await e.tile(-1, 2), ys = (q.data[2] as unknown as [number, unknown][]).map(l => l[0]); assert.equal(Math.min(...ys), 0); assert.equal(Math.max(...ys), 127); assert.equal(q.area!.ids.length, 64 * 256); assert.ok(q.pal.includes('minecraft:lava[level=0]') && q.pal.includes('minecraft:netherrack') && !/water|minecraft:(stone|deepslate|grass)/.test(q.pal.join()), q.pal.join());
  // то же через потоки: пул и его сторона знают, какое это измерение
  const work = serve(1n, gameFile, 99, 'the_nether'), pool: Pool = new Pool(1n, [m => void work(m).then(([r]) => pool.got(0, r))], 'the_nether'), e2 = await Endless.load(1n, gameFile, undefined, pool, undefined, 'the_nether'), q2 = await e2.tile(-1, 2); assert.deepEqual(q2, q);
});
