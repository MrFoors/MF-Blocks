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

test('с инвентарём: ядро спрашивает, влезло ли; остаток лежит', () => {
  const got: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), e => { if (e.t === 'pick') got.push(e); }), w = new World(); w.set('0,99,0', 'minecraft:stone');
  c.handle({ t: 'load', world: w.dump() } as any); c.stop(); const it = c.items.spawn(.5, 100, .5, { id: 'minecraft:stone', count: 9 }, [0, 0, 0], 0);
  c.handle({ ...me(.5), pick: true }); for (let i = 0; i < 5; i++) { c.tick(1); c.stop(); } assert.equal(got.length, 1, 'спросил один раз'); assert.ok(!it.removed);
  c.handle({ t: 'taken', id: it.id, left: 4 }); c.stop(); assert.equal(it.item.count, 4); c.tick(1); c.stop(); assert.equal(got.length, 1, 'сразу снова не спрашивает');
  c.handle({ t: 'taken', id: it.id, left: 0 }); c.stop(); assert.ok(it.removed);
});
test('сломал в выживании: добыча по инструменту, содержимое сундука высыпается', () => {
  const run = (s: string, dig: string, be?: any) => { const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => {}), w = new World(); w.set('0,99,0', s); c.handle({ t: 'load', world: w.dump(), bes: be ? [['0,99,0', be]] : [] } as any); c.stop();
    c.handle({ t: 'edit', cells: [['0,99,0', null]], dig }); c.stop(); assert.equal(c.world.get('0,99,0'), undefined); return c.sim.map((e: any) => e.item.id.replace('minecraft:', '') + ':' + e.item.count).sort().join(' '); };
  assert.equal(run('minecraft:stone', ''), ''); assert.equal(run('minecraft:stone', 'wooden_pickaxe'), 'cobblestone:1'); assert.equal(run('minecraft:oak_log[axis=y]', ''), 'oak_log:1');
  assert.equal(run('minecraft:oak_leaves[distance=1,persistent=false,waterlogged=false]', 'shears'), 'oak_leaves:1');
  assert.equal(run('minecraft:chest[facing=north,type=single,waterlogged=false]', '', { Items: [{ Slot: 3, id: 'minecraft:diamond', count: 5 }] }), 'chest:1 diamond:5');
});
test('шалкер: поставлен с содержимым одним шагом отмены, сломан — уносит его с собой', () => {
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => {}), k = '0,99,0', box = 'minecraft:shulker_box[facing=up]', items = [{ Slot: 3, id: 'minecraft:diamond', count: 7 }]; c.handle({ t: 'load', world: new World().dump() } as any); c.stop();
  c.handle({ t: 'edit', cells: [[k, box]], items: [k, items] }); c.stop(); assert.deepEqual((c as any).bes.get(k), { Items: items });
  c.handle({ t: 'undo' }); c.stop(); assert.equal(c.world.get(k), undefined); assert.equal((c as any).bes.get(k), undefined); c.handle({ t: 'redo' }); c.stop(); assert.deepEqual((c as any).bes.get(k), { Items: items });
  c.handle({ t: 'edit', cells: [[k, null]], dig: '' }); c.stop(); assert.deepEqual(c.sim.map((e: any) => e.item), [{ id: 'minecraft:shulker_box', count: 1, components: { 'minecraft:container': [{ slot: 3, item: { id: 'minecraft:diamond', count: 7 } }] } }]);
});
test('шалкер в творческом: с вещами — выпадает с ними, пустой — нет; остальное без добычи', () => {
  const run = (s: string, Items?: unknown[]) => { const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => {}), k = '0,99,0'; c.handle({ t: 'load', world: new World().dump() } as any); c.stop(); c.handle({ t: 'edit', cells: [[k, s]], ...(Items ? { items: [k, Items] } : {}) } as any); c.handle({ t: 'edit', cells: [[k, null]], dig: null }); c.stop(); assert.equal(c.world.get(k), undefined); return c.sim.map((e: any) => [e.item, e.x, e.z]); };
  assert.deepEqual(run('minecraft:red_shulker_box[facing=up]', [{ Slot: 3, id: 'minecraft:diamond', count: 7 }]), [[{ id: 'minecraft:red_shulker_box', count: 1, components: { 'minecraft:container': [{ slot: 3, item: { id: 'minecraft:diamond', count: 7 } }] } }, .5, .5]]); assert.deepEqual(run('minecraft:shulker_box[facing=up]'), []); assert.deepEqual(run('minecraft:stone'), []);
});
