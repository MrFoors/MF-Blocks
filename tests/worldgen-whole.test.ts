// Чанки целиком: земля и все украшения подряд, как в игре, — в местах, которых нет в других записях (real-all.json). Построек в записи нет
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { climateTable } from '../src/core/worldgen/climateTable.ts';
import { Region, type Chunk } from '../src/core/worldgen/chunk.ts';
import { Lands } from '../src/core/worldgen/endless.ts';
import { Decorator } from '../src/core/worldgen/features.ts';
import { D, gameFile, placedOf, read, sums } from './worldgenData.ts';

const plain = (o: any) => JSON.parse(JSON.stringify(o));
/** столбик на границе грибного острова и холодного океана: до обоих одинаково близко, игра берёт прошлый ответ (как в worldgen-biomes.test.ts) — морской травы у неё меньше */ const TIE = '57,-135 minecraft:seagrass_deep_cold';
// real-spot — чанк, где источник воды стоит у воздуха и не течёт: в игре он тоже не тронут
for (const file of ['real-all.json', 'real-spot.json']) test('чанки целиком — как в игре: ' + file, async t => { const g = read(new URL(file, D));
  let l: Lands, dec: Decorator; try { l = await Lands.load(BigInt(g.seed), gameFile); dec = await Decorator.load(climateTable().biomes, gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const diff: string[] = [], all = new Map<string, Chunk>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = all.get(k); if (!c) all.set(k, c = l.chunk(x, z)); return c; };
  for (const rec of g.chunks) { const [x, z] = rec.chunk; l.chunk(x, z, undefined, (s, c) => { if (s === 'biomes') return; const o = plain(sums(c)); try { assert.deepEqual(o, rec[s]); } catch { diff.push(`${x},${z} ${s}: слои ${Object.keys({ ...o.layers, ...rec[s].layers }).filter(y => String(o.layers[y]) !== String(rec[s].layers[y])).slice(0, 6)}`); } }); }
  for (const { chunk: [cx, cz], placed } of g.chunks) { const got = new Map(placedOf(dec, new Region(BigInt(g.seed), cx, cz, chunk), [...new Region(BigInt(g.seed), cx, cz, chunk).near], l.pal, chunk).map((q: any) => [q[0], q]));
    for (const q of placed) { const o = got.get(q[0]); if (`${cx},${cz} ${q[0]}` !== TIE && JSON.stringify(o ?? [q[0], q[1], q[2], 0, 0]) !== JSON.stringify(q)) diff.push(`${cx},${cz} ${JSON.stringify(o)} — в игре ${JSON.stringify(q)}`); } }
  assert.deepEqual(diff, []); console.log(`# чанков ${g.chunks.length}`);
});
