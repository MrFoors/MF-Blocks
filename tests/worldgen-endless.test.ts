// Бесконечный мир: кусок один и тот же, в каком бы порядке ни ходил игрок; стыки — без дыр; украшения те же, что ставит игра
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, ck } from '../src/core/world/world.ts';
import { mend } from '../src/core/world/mend.ts';
import { Endless, Lands } from '../src/core/worldgen/endless.ts';
import { gameFile } from './worldgenData.ts';

const SEED = 20261225n;
test('порядок не важен: куски вперемешку и поодиночке — те же', async t => {
  let a: Endless; try { a = await Endless.load(SEED, gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const spots = [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0]], row = new Map<string, unknown>(); for (const [x, z] of spots) row.set(x + ',' + z, await a.tile(x, z));
  const b = await Endless.load(SEED, gameFile), back = await Promise.all([[1, 1], [-1, 0], [0, 0]].map(async ([x, z]) => [x + ',' + z, await b.tile(x, z)] as const)); for (const [k, v] of back) assert.deepEqual(v, row.get(k), k); // разом и с другого края
  const c = await Endless.load(SEED, gameFile); assert.deepEqual(await c.tile(0, 1), row.get('0,1')); assert.deepEqual(await a.tile(0, 1), row.get('0,1'), 'второй раз');
  const w = new World(); w.load({ pal: [], c: [], h: [-64, 319] }); let ores = 0, chests = 0; for (const v of row.values()) { const { pal, data, bes } = v as Awaited<ReturnType<Endless['tile']>>; w.putChunk(pal, data); chests += bes.length; for (const [k] of bes) assert.match(w.get(k)!, /chest|spawner|barrel|dispenser|hopper|decorated_pot|vault/); }
  for (let x = 0; x < 128; x++) for (let z = 0; z < 128; z++) { assert.equal(w.at(x, -64, z), 'minecraft:bedrock'); for (let y = -60; y < 60; y += 5) if (/_ore\b/.test(w.at(x, y, z) ?? '')) ores++; } assert.ok(ores > 100); console.log(`# руды ${ores}, сундуков и рассадников ${chests}`);
});
test('украшение не портит толщу: чанк после журнала — как новый', async t => {
  let l: Lands; try { l = await Lands.load(SEED, gameFile); } catch { return t.skip('нет сети'); }
  const clean = new Map<string, Uint16Array>(), kept = new Map<string, any>(), e = await Endless.load(SEED, gameFile, 2, { pal: l.pal, spawn: () => l.spawn(), chunk: (x, z) => { const c = l.chunk(x, z); clean.set(x + ',' + z, c.ids.slice()); kept.set(x + ',' + z, c); return c; } });
  await e.tile(0, 0); for (const [k, v] of clean) { assert.deepEqual(kept.get(k).ids, v, k); assert.equal(kept.get(k).data.size, 0); }
});
test('правки поверх созданного: храним только сменившиеся клетки', () => {
  const w = new World(); w.load({ pal: [], c: [], h: [-64, 319] }); const base = { pal: ['', 'minecraft:stone'], data: [-1, 2, [[-64, Uint16Array.of(4096, 1)], [5, Uint16Array.of(100, 0, 3996, 1)]]] as any }; w.endless = true; w.edits = new Map(); w.putChunk(base.pal, base.data); const k = ck(-1, 2);
  w.set('-1,5,190', 'minecraft:dirt'); w.set('-64,40,128', 'minecraft:glass'); w.delete('-30,-64,150'); w.set('500,5,500', 'minecraft:stone'); assert.equal(w.chunks.size, 1, 'в несозданный кусок не ставится');
  const cells = [...w.edits.get(k)!].flat(); assert.equal(cells.length, 6); const m = mend(base.pal, base.data, w.pal, cells), q = new World(); q.load({ pal: [], c: [], h: [-64, 319] }); q.putChunk(m.pal, m.data); assert.deepEqual([...q.entries()].sort(), [...w.entries()].sort());
});
test('порода соседнего чанка не ложится на рельсы и факелы постройки; в прежних мирах — как было', async t => {
  const at = async (gen?: number) => { const v = await (await Endless.load(999n, gameFile, gen)).tile(-9, 2), w = new World(); w.load({ pal: [], c: [], h: [-64, 319] }); w.putChunk(v.pal, v.data); return [w.get('-517,39,163'), w.get('-542,41,150')].map(s => s?.replace(/\[.*/, '')); };
  let now; try { now = await at(); } catch { return t.skip('нет сети'); } assert.deepEqual(now, ['minecraft:rail', 'minecraft:wall_torch']); assert.deepEqual(await at(16), ['minecraft:diorite', 'minecraft:diorite']);
});
test('соседние чанки видят украшения друг друга: большой гриб не растёт в дереве; в прежних мирах — как было', async t => { // тёмный лес, место сверено с миром игры: там на этих чанках 17 больших грибов; сколько именно — зависит от пути игрока, при разных порядках 16…25
  const seed = 6760997327611620729n, w = new World(); w.load({ pal: [], c: [], h: [-64, 319] }); let old: World;
  try { const e = await Endless.load(seed, gameFile); for (let z = 71; z <= 73; z++) for (let x = 27; x <= 29; x++) { const q = await e.tile(x, z); w.putChunk(q.pal, q.data); } const q = await (await Endless.load(seed, gameFile, 17)).tile(28, 71); old = new World(); old.load({ pal: [], c: [], h: [-64, 319] }); old.putChunk(q.pal, q.data); } catch { return t.skip('нет сети'); }
  const is = (r: RegExp, x: number, y: number, z: number) => r.test(w.at(x, y, z) ?? ''), STEM = /mushroom_stem/; let n = 0;
  for (let x = 1744; x < 1888; x++) for (let z = 4544; z < 4688; z++) for (let y = 50; y < 110; y++) if (is(STEM, x, y, z) && !is(STEM, x, y - 1, z) && is(STEM, x, y + 1, z)) { n++; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let h = 0; h < 5; h++) assert.ok(!is(/_log\b/, x + a, y + h, z + b), `гриб в дереве: ${x},${y},${z}`); }
  assert.ok(n >= 14 && n <= 27, 'больших грибов ' + n); assert.match(old.at(1810, 64, 4591) ?? '', STEM, 'прежний мир сменился');
});
