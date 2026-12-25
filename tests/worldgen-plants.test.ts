// Растения без деревьев, пятна, родники, лёд и снег против записи игры: на условной земле (plants-*) и в настоящих чанках (real-plants)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { climateTable } from '../src/core/worldgen/climateTable.ts';
import { state } from '../src/core/structure/site.ts';
import { BLOCKS } from '../src/core/world/blocks.ts';
import { Region, solid, type Chunk } from '../src/core/worldgen/chunk.ts';
import { Lands } from '../src/core/worldgen/endless.ts';
import { Decorator } from '../src/core/worldgen/features.ts';
import { D, compare, gameFile, placedOf, read } from './worldgenData.ts';

const PLANTS = ['simple_block', 'disk', 'block_column', 'vines', 'spring_feature', 'freeze_top_layer', 'simple_random_selector', 'weighted_random_selector'];
test('карты высот: что считается твёрдым — как тег игры', async t => {
  const tag = async (n: string): Promise<string[]> => (await Promise.all((await gameFile(`tags/block/${n}.json`)).values.map((v: string) => v[0] === '#' ? tag(v.slice(11)) : [v.slice(10)]))).flat();
  let on: Set<string>; try { on = new Set(await tag('blocks_motion_in_heightmap')); } catch (e) { console.error(String(e)); return t.skip('нет сети'); } assert.deepEqual(Object.keys(BLOCKS).filter(n => solid(state(n)) !== on.has(n)), []);
});
compare('plants', PLANTS);
test('растения в настоящих чанках — как в игре', async t => {
  const g = read(new URL('real-plants.json', D)); let l: Lands, dec: Decorator; try { l = await Lands.load(BigInt(g.seed), gameFile); dec = await Decorator.load(climateTable().biomes, gameFile, PLANTS); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const all = new Map<string, Chunk>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = all.get(k); if (!c) all.set(k, c = l.chunk(x, z)); return c; }, diff: string[] = []; let ms = 0, n = 0;
  for (const { chunk: [cx, cz], placed } of g.chunks) { if (cx === 57 && cz === -135) continue; // до двух биомов одинаково близко: см. TIES в worldgen-biomes.test.ts
    const r = new Region(BigInt(g.seed), cx, cz, chunk), got = placedOf(dec, r, [...r.near], l.pal, chunk);
    const a = new Map(got.map((q: any) => [q[0], JSON.stringify(q)])), b = new Map(placed.map((q: any) => [q[0], JSON.stringify(q)])); for (const k of new Set([...a.keys(), ...b.keys()])) if (a.get(k) !== b.get(k)) diff.push(`${cx},${cz} ${a.get(k)} — в игре ${b.get(k)}`); n += placed.filter((q: any) => q[3]).length; }
  console.log(`# сработавших украшений: ${n}`); assert.deepEqual(diff, []);
});
