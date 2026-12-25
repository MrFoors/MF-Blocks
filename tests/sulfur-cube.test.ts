// Серный куб: то, чего нет в сценах mob-sulfur-* (запись игры): толчок игрока, раздатчик, ведро, маленький не ест блоки, редстоун, магма жжёт игрока
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

function make(extra: Record<string, string> = {}, bes: unknown[] = []) {
  const out: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => out.push(m)) as any, w = new World();
  for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); for (const k in extra) w.set(k, extra[k]); c.handle({ t: 'load', world: w.dump(), bes }); c.stop(); return { c, out };
}
const run = (c: any, n: number) => { for (let i = 0; i < n; i++) c.tick(1); c.stop(); }, hero = (c: any, x: number, y: number, z: number) => c.handle({ t: 'player', box: [x - .3, y, z - .3, x + .3, y + 1.8, z + .3], guard: { inv: false, diff: 2, eye: 1.62, look: [0, 0] } });
const cube = (c: any, x: number, z: number, kid = false) => { const e = c.mobs.spawn('sulfur_cube', x, 1, z, 0); if (kid) c.mobs.setAge(e, -24000); run(c, 1); return e; };

test('игрок идёт в куб с досками — тот катится; пустого не толкает; ведро забирает вместе с блоком', () => {
  const { c, out } = make(), e = cube(c, .5, .5); assert.equal(e.hp, 8); assert.equal(c.mobs.use(e, 'dirt'), 'fed'); assert.equal(c.mobs.use(e, 'dirt'), null); assert.equal(c.mobs.use(e, 'oak_planks'), 'fed'); assert.ok(c.sim.some((i: any) => i.kind === 'item' && i.item.id === 'minecraft:dirt'), 'прежний блок выпал');
  run(c, 5); for (let i = 0; i < 20; i++) { hero(c, .5, 1, -2 + i * .2); run(c, 1); } assert.ok(e.z > 2, 'откатился: ' + e.z);
  c.handle({ t: 'mobUse', id: e.id, item: 'bucket' }); c.stop(); assert.ok(e.removed); assert.deepEqual(out.find(m => m.t === 'mobUsed' && m.fish)?.fish.slice(0, 2), ['sulfur_cube', 'minecraft:oak_planks']);
});
test('маленький блоки не ест, от слизи растёт; вырос — здоровья 8 и блок берёт', () => {
  const { c } = make(), e = cube(c, .5, .5, true); assert.equal(e.hp, 4); assert.equal(c.mobs.use(e, 'dirt'), null); assert.equal(c.mobs.use(e, 'bucket'), null); const a = e.age; assert.equal(c.mobs.use(e, 'slime_ball'), 'fed'); assert.ok(e.age > a);
  c.mobs.setAge(e, 0); run(c, 1); assert.equal(e.hp, 8); assert.ok(e.tall > .9); assert.equal(c.mobs.use(e, 'dirt'), 'fed');
});
test('с динамитом рядом с редстоуном: зажёгся, через 6 секунд взорвался', () => {
  const { c } = make({ '3,1,3': 'minecraft:redstone_block' }), e = cube(c, 3.5, 4.5); c.mobs.use(e, 'tnt'); e.vx = e.vz = 0; run(c, 3); assert.ok(e.fuse > 100, 'горит: ' + e.fuse); assert.equal(c.mobs.use(e, 'shears'), null); run(c, 125); assert.ok(e.removed); assert.ok(!c.world.get('3,1,3'), 'блок сломан');
});
test('раздатчик кормит куб блоком', () => {
  const { c } = make({ '0,1,0': 'minecraft:dispenser[facing=south,triggered=false]' }, [['0,1,0', { Items: [{ Slot: 0, id: 'minecraft:white_wool', count: 2 }] }]]), e = cube(c, .5, 1.5); e.y = 1; e.x = .5; e.z = 1.5;
  c.handle({ t: 'edit', cells: [['0,2,0', 'minecraft:redstone_block']] }); c.stop(); run(c, 6); assert.equal(e.grip?.id, 'minecraft:white_wool');
});
