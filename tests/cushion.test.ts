// Подушка и бирка — чего нет в записи игры: сесть, встать, сломать под сидящим; имя переживает сохранение и показ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';

const setup = () => {
  const out: any[] = [], w = new World(); for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) w.set(`${x},0,${z}`, 'minecraft:stone');
  const core = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => out.push(m)); core.handle({ t: 'load', world: w.dump() }); core.stop();
  const stand = () => core.handle({ t: 'player', box: [.2, 1, .2, .8, 2.8, .8], guard: { inv: false, eye: 1.62 } } as any); stand(); core.stop(); return { core, out, stand };
};
test('подушка: сесть, встать, сломать — выпадает', () => {
  const { core, out } = setup(), said = (t: string) => out.filter(m => m.t === t);
  core.handle({ t: 'cushion', pos: [.5, 1, .5], yaw: 50, color: 'red' }); const e = core.sim.find((q: any) => q.type === 'cushion') as any; assert.equal(e.yaw, 90);
  core.handle({ t: 'cushion', pos: [.5, 1, .5], yaw: 0, color: 'blue' }); assert.equal(core.sim.length, 1, 'вторая на то же место не ложится');
  core.handle({ t: 'mobUse', id: e.id, item: 'stick' }); assert.equal(said('mobUsed').at(-1).what, 'ride');
  core.handle({ t: 'mobUse', id: e.id, item: '' }); assert.equal(said('mobUsed').filter(m => m.what === 'ride').length, 1, 'занята');
  core.handle({ t: 'dismount' }); assert.deepEqual(said('teleport').at(-1).pos, [.5, 1.25, .5]);
  core.handle({ t: 'mobUse', id: e.id, item: '' }); core.handle({ t: 'mobHit', id: e.id, dmg: 1, pos: [.5, 1, 2.5], yaw: 180 });
  assert.deepEqual(said('teleport').at(-1).pos, [.5, 1, .5]); assert.deepEqual(core.sim.map((q: any) => q.item?.id), ['minecraft:red_cushion']); core.stop();
});
test('бирка: имя, без имени — ничего', () => {
  const { core, out } = setup(); const e = core.mobs.spawn('cow', 1.5, 1, 1.5)!;
  core.handle({ t: 'mobUse', id: e.id, item: 'name_tag' }); assert.equal(e.name, undefined);
  core.handle({ t: 'mobUse', id: e.id, item: 'name_tag', it: { id: 'minecraft:name_tag', count: 1, components: { 'minecraft:custom_name': { text: 'Бурёнка' } } } }); core.stop();
  assert.equal(e.name, 'Бурёнка'); assert.equal(out.filter(m => m.t === 'mobs').at(-1).set[0][16], 'Бурёнка');
  out.length = 0; core.handle({ t: 'liveDump' }); assert.equal(out.find(m => m.t === 'live').live.sim[0].name, 'Бурёнка'); core.stop();
});
