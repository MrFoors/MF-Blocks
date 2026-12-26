// Пещеры с мхом и капельником, озёра, кораллы, льды, валуны и бледный сад — в настоящих чанках против записи игры (real-caves)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { climateTable } from '../src/core/worldgen/climateTable.ts';
import { Region, type Chunk } from '../src/core/worldgen/chunk.ts';
import { Lands } from '../src/core/worldgen/endless.ts';
import { CAVES, Decorator, WOODS } from '../src/core/worldgen/features.ts';
import { D, gameFile, placedOf, read, recorded } from './worldgenData.ts';

/** запись настоящих чанков против нашей; возвращает, какие украшения в ней встали */
async function check(file: string, t: { skip: (m: string) => void }) {
  const g = read(new URL(file, D)); let l: Lands, dec: Decorator; try { l = await Lands.load(BigInt(g.seed), gameFile); dec = await Decorator.load(climateTable().biomes, gameFile); recorded(dec, g); } catch (e) { console.error(String(e)); t.skip('нет сети'); return null; }
  const all = new Map<string, Chunk>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = all.get(k); if (!c) all.set(k, c = l.chunk(x, z)); return c; }, diff: string[] = [], seen = new Set<string>();
  for (const { chunk: [cx, cz], placed } of g.chunks) { const r = new Region(BigInt(g.seed), cx, cz, chunk), got = placedOf(dec, r, [...r.near], l.pal, chunk);
    placed.forEach((q: any, i: number) => { if (q[3]) seen.add(q[0]); if (JSON.stringify(got[i]) !== JSON.stringify(q)) diff.push(`${cx},${cz} ${JSON.stringify(got[i])} — в игре ${JSON.stringify(q)}`); }); }
  assert.deepEqual(diff, []);
  const data: any = {}, hidden = (o: any) => Object.fromEntries(Object.entries(o).filter(([, d]: any) => /archaeology/.test(d.LootTable ?? '')).map(([k, d]: any) => [k, [d.LootTable, d.LootTableSeed]])); // подозрительный песок колодца: таблица и число
  for (const c of all.values()) for (const [k, d] of c.data) data[k] = { ...d, LootTable: 'minecraft:' + d.LootTable }; assert.deepEqual(hidden(data), hidden(g.data ?? {}), 'находки'); return seen;
}
test('пещеры, озёра, кораллы, льды, бледный сад — как в игре', async t => { const seen = await check('real-caves.json', t); if (seen) assert.ok(seen.size >= 20, 'видов украшений в записи: ' + seen.size); });
test('скалк глубокой тьмы — как в игре', async t => { const seen = await check('real-deep.json', t); if (seen) assert.equal(seen.size, 2); });
test('окаменелости, колодец, серный родник — как в игре', async t => { if (!existsSync(new URL('real-stamps.json', D))) return t.skip('нет записи'); const seen = await check('real-stamps.json', t); if (seen) assert.deepEqual([...seen].sort(), ['desert_well', 'fossil_lower', 'fossil_upper', 'rooted_sulfur_spring'].map(n => 'minecraft:' + n)); });
test('в мирах до десятой версии их нет', async t => {
  let old: Decorator; try { old = await Decorator.load(['desert', 'sulfur_caves'], gameFile, CAVES); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const names = (old as unknown as { list: { name: string }[] }).list.map(p => p.name); assert.ok(names.includes('sulfur_pool')); for (const n of ['desert_well', 'fossil_upper', 'fossil_lower', 'rooted_sulfur_spring']) assert.ok(!names.includes(n), n);
});
test('в мирах до восьмой версии новых украшений нет', async t => {
  let old: Decorator; try { old = await Decorator.load(['lush_caves', 'dripstone_caves', 'pale_garden', 'deep_dark', 'plains'], gameFile, WOODS); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const names = (old as unknown as { list: { name: string }[] }).list.map(p => p.name); assert.ok(names.includes('trees_plains')); for (const n of ['lake_lava_surface', 'pointed_dripstone', 'glow_lichen', 'pale_garden_vegetation', 'lush_caves_clay', 'sculk_patch_deep_dark']) assert.ok(!names.includes(n), n);
});
