// Счастливый гаст: то, чего нет в сценах mob-happy-ghast и mob-ghastling (запись игры): упряжь, полёт верхом, стоят на нём, высушенный гаст в воде, гастёнок вырос
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

function make() {
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => {}) as any, w = new World(); for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) w.set(`${x},0,${z}`, 'minecraft:stone');
  c.handle({ t: 'load', world: w.dump(), bes: [] }); c.stop(); return c;
}
const run = (c: any, n: number) => { for (let i = 0; i < n; i++) c.tick(1); c.stop(); }, hero = (c: any, x: number, y: number, z: number) => c.handle({ t: 'player', box: [x - .3, y, z - .3, x + .3, y + 1.8, z + .3], guard: { inv: false, diff: 2, eye: 1.62, look: [0, 0] } });

test('без упряжи не катает; в упряжи летит, куда смотрит всадник, прыжок — вверх; ножницы снимают', () => {
  const c = make(), g = c.mobs.spawn('happy_ghast', .5, 5, .5, 0); assert.equal(c.mobs.use(g, ''), null); assert.equal(c.mobs.use(g, 'cyan_harness'), 'fed'); assert.equal(g.barding, 'cyan');
  c.handle({ t: 'mobUse', id: g.id, item: '' }); assert.ok(g.rider); c.handle({ t: 'rideInput', fwd: 1, side: 0, yaw: 0, pitch: 0 }); run(c, 40); assert.ok(g.z > 5, 'вперёд ' + g.z); assert.ok(Math.abs(g.y - 5) < .1); const y = g.y; c.handle({ t: 'rideInput', fwd: 0, side: 0, yaw: 0, pitch: 0, run: true }); run(c, 40); assert.ok(g.y > y + 2, 'вверх ' + g.y);
  hero(c, g.x, g.y + 4, g.z); c.handle({ t: 'dismount' }); assert.ok(!g.rider); assert.equal(c.mobs.use(g, 'shears'), 'shear'); assert.equal(g.barding, undefined); c.stop();
});
test('игрок стоит сверху — гаст замирает; ушёл — полетел дальше', () => {
  const c = make(), g = c.mobs.spawn('happy_ghast', .5, 5, .5, 0); run(c, 70); hero(c, g.x, g.y + 5, g.z); run(c, 3); const p = [g.x, g.y, g.z]; run(c, 100); assert.deepEqual([g.x, g.y, g.z], p); c.handle({ t: 'player', box: null }); run(c, 100); assert.notDeepEqual([g.x, g.y, g.z], p);
});
test('высушенный гаст: в воде за четыре шага — гастёнок, на суше — сохнет; гастёнок вырос — ведёт себя как взрослый', () => {
  const c = make(); c.handle({ t: 'edit', cells: [['3,1,3', 'minecraft:dried_ghast[facing=west,hydration=0,waterlogged=true]'], ['-3,1,-3', 'minecraft:dried_ghast[facing=west,hydration=1,waterlogged=false]']] }); c.stop();
  for (let i = 0; i < 60000 && !c.sim.some((e: any) => e.type === 'happy_ghast'); i++) c.tick(1); c.stop(); const g = c.sim.find((e: any) => e.type === 'happy_ghast'); assert.ok(g && g.age < 0 && g.tall < 1, 'гастёнок'); assert.match(c.world.get('3,1,3') ?? '', /water/); assert.match(c.world.get('-3,1,-3'), /hydration=0/);
  c.mobs.setAge(g, -5); run(c, 200); assert.ok(g.age >= 0 && g.tall === 4 && g.hp > 0); c.stop();
});
