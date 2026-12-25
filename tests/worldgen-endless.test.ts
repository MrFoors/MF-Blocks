// Бесконечный мир: кусок один и тот же, в каком бы порядке ни ходил игрок; стыки — без дыр; украшения те же, что ставит игра
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world/world.ts';
import { Endless, Lands } from '../src/core/worldgen/endless.ts';
import { gameFile } from './worldgenData.ts';

const SEED = 20261225n;
test('порядок не важен: куски вперемешку и поодиночке — те же', async t => {
  let a: Endless; try { a = await Endless.load(SEED, gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const spots = [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0]], row = new Map<string, unknown>(); for (const [x, z] of spots) row.set(x + ',' + z, await a.tile(x, z));
  const b = await Endless.load(SEED, gameFile), back = await Promise.all([[1, 1], [-1, 0], [0, 0]].map(async ([x, z]) => [x + ',' + z, await b.tile(x, z)] as const)); for (const [k, v] of back) assert.deepEqual(v, row.get(k), k); // разом и с другого края
  const c = await Endless.load(SEED, gameFile); assert.deepEqual(await c.tile(0, 1), row.get('0,1')); assert.deepEqual(await a.tile(0, 1), row.get('0,1'), 'второй раз');
  const w = new World(); w.load({ pal: [], c: [], h: [-64, 319] }); let ores = 0, chests = 0; for (const v of row.values()) { const { pal, data, bes } = v as Awaited<ReturnType<Endless['tile']>>; w.putChunk(pal, data); chests += bes.length; for (const [k] of bes) assert.match(w.get(k)!, /chest|spawner/); }
  for (let x = 0; x < 128; x++) for (let z = 0; z < 128; z++) { assert.equal(w.at(x, -64, z), 'minecraft:bedrock'); for (let y = -60; y < 60; y += 5) if (/_ore\b/.test(w.at(x, y, z) ?? '')) ores++; } assert.ok(ores > 100); console.log(`# руды ${ores}, сундуков и рассадников ${chests}`);
});
test('украшение не портит толщу: чанк после журнала — как новый', async t => {
  let l: Lands; try { l = await Lands.load(SEED, gameFile); } catch { return t.skip('нет сети'); }
  const clean = new Map<string, Uint16Array>(), kept = new Map<string, any>(), e = await Endless.load(SEED, gameFile, { pal: l.pal, chunk: (x, z) => { const c = l.chunk(x, z); clean.set(x + ',' + z, c.ids.slice()); kept.set(x + ',' + z, c); return c; } });
  await e.tile(0, 0); for (const [k, v] of clean) { assert.deepEqual(kept.get(k).ids, v, k); assert.equal(kept.get(k).data.size, 0); }
});
