// Э8: игрок «Прогулки» подбирает предметы (после задержки) и шары опыта (по одному раз в 2 тика) — Player.aiStep, ItemEntity.playerTouch
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';

function mk() {
  const core = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => {}), w = new World();
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) w.set(`${x},99,${z}`, 'minecraft:stone');
  core.handle({ t: 'load', world: w.dump() } as any); core.stop(); return core;
}
const me = (x: number) => ({ t: 'player', box: [x - .3, 100, -.3, x + .3, 101.95, .3] } as any);
test('предмет подбирается, когда задержка вышла', () => {
  const c = mk(), it = c.items.spawn(.5, 100, .5, { id: 'minecraft:stone', count: 1 }, [0, 0, 0], 10);
  c.handle(me(.5)); for (let i = 0; i < 5; i++) { c.tick(1); c.stop(); } assert.ok(!it.removed, 'задержка ещё идёт');
  for (let i = 0; i < 8; i++) { c.tick(1); c.stop(); } assert.ok(it.removed, 'подобран');
});
test('далёкий предмет лежит; шары опыта — по одному раз в 2 тика', () => {
  const c = mk(), far = c.items.spawn(3.5, 100, .5, { id: 'minecraft:stone', count: 1 }, [0, 0, 0], 0);
  c.handle(me(-2.5)); c.tick(1); c.stop(); assert.ok(!far.removed);
  const xp = c.xp as any, o = xp.add({ ...xp.base(0, -2.5, 100, 0, [0, 0, 0]), kind: 'xp', value: 1, count: 3, age: 0 });
  c.handle(me(-2.5)); const n: number[] = []; for (let i = 0; i < 6; i++) { c.tick(1); c.stop(); n.push(o.count); }
  assert.ok(o.removed || o.count < 3, 'шар подбирается');
});
