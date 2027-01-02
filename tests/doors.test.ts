// Дверь — две половины (DoorBlock.updateShape): без одной нет и другой, выпадает одна дверь
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

test('дверь: сломали любую половину — нет обеих, выпала одна', t => {
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }) as any, door = (h: string) => `minecraft:oak_door[facing=south,half=${h},hinge=left,open=false,powered=false]`; t.after(() => c.stop?.());
  c.handle({ t: 'rules', rules: { flow: true, fire: true, gravity: true, redstone: true, drops: true, grow: 0 } });
  const left = () => [c.world.at(0, 1, 0), c.world.at(0, 2, 0), c.sim.filter((e: any) => !e.removed && e.item?.id === 'minecraft:oak_door').length];
  for (const [how, go] of [['верх рукой', () => c.handle({ t: 'edit', cells: [['0,2,0', null]], dig: '' })], ['низ рукой', () => c.handle({ t: 'edit', cells: [['0,1,0', null]], dig: '' })], ['зомби', () => c.mobs.env.set(0, 2, 0, null)]] as const) {
    c.sim.length = 0; c.handle({ t: 'edit', cells: [['0,0,0', 'minecraft:stone'], ['0,1,0', door('lower')], ['0,2,0', door('upper')]] }); assert.equal(c.world.at(0, 1, 0), door('lower'), how); go(); assert.deepEqual(left(), [undefined, undefined, 1], how);
  }
});
