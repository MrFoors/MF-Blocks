// Костёр: сохранили и открыли — еда на месте, занятый костёр и сырое не к месту — предмет цел
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { touch } from '../src/core/world/touch.ts';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

const S = 'minecraft:campfire[facing=north,lit=true,signal_fire=false,waterlogged=false]', full = { Items: [0, 1, 2, 3].map(Slot => ({ Slot, id: 'minecraft:beef', count: 1 })) };
test('что тратится', () => { assert.deepEqual([touch(S, 'beef'), touch(S, 'beef', undefined, false, full), touch(S, 'stone'), touch(S, 'cooked_beef')], [{ spend: 1 }, { spend: 0 }, null, null]); });
test('загруженный костёр дожаривает: без времени — с начала, со временем из файла игры — с того же места', () => {
  const run = (bes: unknown, n: number) => { const w = new World(); w.set('0,0,0', 'minecraft:stone'); w.set('0,1,0', S); const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => {}); c.handle({ t: 'load', world: w.dump(), bes: [['0,1,0', bes]] }); c.stop(); for (let i = 0; i < n; i++) { c.tick(1); c.stop(); } return [(c.bes.get('0,1,0') as any)?.Items?.length ?? 0, c.sim.filter(e => e.kind === 'item').map(e => (e as any).item.id)]; };
  const beef = { Items: [{ Slot: 2, id: 'minecraft:beef', count: 1 }] }; assert.deepEqual(run(beef, 599), [1, []]); assert.deepEqual(run(beef, 601), [0, ['minecraft:cooked_beef']]);
  assert.deepEqual(run({ ...beef, CookingTimes: [0, 0, 590, 0], CookingTotalTimes: [0, 0, 600, 0] }, 12), [0, ['minecraft:cooked_beef']]);
});
