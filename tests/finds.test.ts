// Находка в подозрительном песке из построек (рукой её кладут иначе — { item }): таблица → данные клетки → кисть отдаёт вещь
import test from 'node:test'; import assert from 'node:assert/strict';
import { contents } from '../src/core/structure/chest.ts';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

test('кисть достаёт то, что положила таблица', () => {
  const table = { pools: [{ rolls: 1, entries: [{ type: 'minecraft:item', name: 'minecraft:diamond' }] }] }, d = contents({ id: 'minecraft:brushable_block', LootTable: 'x', LootTableSeed: '5' }, table)!, w = new World(); w.set('0,9,0', 'minecraft:stone'); w.set('0,10,0', 'minecraft:suspicious_sand[dusted=0]');
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }) as any; c.handle({ t: 'load', world: w.dump(), bes: [['0,10,0', d]] }); c.stop();
  for (let i = 0; i < 10; i++) { c.handle({ t: 'brush', k: '0,10,0', side: 'up' }); for (let j = 0; j < 10; j++) c.tick(1); c.stop(); }
  assert.equal(c.world.get('0,10,0'), 'minecraft:sand'); assert.deepEqual(c.sim.filter((e: any) => e.kind === 'item').map((e: any) => e.item.id), ['minecraft:diamond']);
});
