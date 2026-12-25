// Где в мире постройки — против записи игры (places.json): три числа мира, круг в 120 чанков, каждая с коробкой и частями
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32 } from 'node:zlib';
import { Places } from '../src/core/worldgen/places.ts';
import { D, anyFile, read } from './worldgenData.ts';

const g = read(new URL('places.json', D)), ours = /^(buried_treasure|desert_pyramid|igloo|jungle_pyramid|mineshaft|ocean_ruin|ruined_portal|shipwreck|swamp_hut)/;
for (const [seed, list] of Object.entries(g.seeds) as [string, any[]][]) test('места построек — как в игре, число мира ' + seed, async t => {
  let p: Places; try { p = await Places.load(BigInt(seed), anyFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const want = list.filter(l => ours.test(l[0])).map(l => JSON.stringify(l)).sort(), got: string[] = [], R = 120, t0 = performance.now();
  for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) for (const s of await p.at(x, z)) got.push(JSON.stringify([s.kind, x, z, s.box, s.pieces.length, crc32(s.pieces.map(q => `[${q.box.join(',')}];`).join(''))]));
  got.sort(); console.log(`${seed}: ${got.length} построек, ${Math.round(performance.now() - t0)} мс`);
  const w = new Set(want), h = new Set(got), miss = want.filter(x => !h.has(x)), extra = got.filter(x => !w.has(x)); if (miss.length + extra.length) console.log('нет', miss.length, miss.slice(0, 12), '\nлишние', extra.length, extra.slice(0, 12));
  assert.deepEqual(got, want);
});
