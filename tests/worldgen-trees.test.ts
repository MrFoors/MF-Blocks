// Деревья, упавшие стволы, большие грибы и бамбук против записи игры: на условной земле (trees-*) и в настоящих чанках вместе с растениями, льдом и снегом (real-woods)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { climateTable } from '../src/core/worldgen/climateTable.ts';
import { Region, type Chunk } from '../src/core/worldgen/chunk.ts';
import { Lands } from '../src/core/worldgen/endless.ts';
import { Decorator } from '../src/core/worldgen/features.ts';
import { D, compare, gameFile, placedOf, read, recorded } from './worldgenData.ts';

compare('trees');
test('леса в настоящих чанках — как в игре', async t => {
  const g = read(new URL('real-woods.json', D)); let l: Lands, dec: Decorator; try { l = await Lands.load(BigInt(g.seed), gameFile); dec = await Decorator.load(climateTable().biomes, gameFile); recorded(dec, g); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const all = new Map<string, Chunk>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = all.get(k); if (!c) all.set(k, c = l.chunk(x, z)); return c; }, diff: string[] = [];
  for (const { chunk: [cx, cz], placed } of g.chunks) { if (cx === 57 && cz === -135) continue; // до двух биомов одинаково близко: см. TIES в worldgen-biomes.test.ts
    const r = new Region(BigInt(g.seed), cx, cz, chunk), got = placedOf(dec, r, [...r.near], l.pal, chunk); placed.forEach((q: any, i: number) => { if (JSON.stringify(got[i]) !== JSON.stringify(q)) diff.push(`${cx},${cz} ${JSON.stringify(got[i])} — в игре ${JSON.stringify(q)}`); }); }
  assert.deepEqual(diff, []);
});
