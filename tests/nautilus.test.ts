// Наутилус: то, чего нет в сценах mob-nautilus* (запись игры): седло и броня, езда, куда смотрит игрок, рывок с отдыхом, дыхание, ножницы
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

function make() {
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => { if ((m as any).t === 'effect') got.push((m as any).id); }) as any, w = new World(), got: string[] = [];
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 0; y < 12; y++) w.set(`${x},${y},${z}`, y ? 'minecraft:water[level=0]' : 'minecraft:stone');
  c.handle({ t: 'load', world: w.dump(), bes: [] }); c.stop(); return { c, got };
}
const run = (c: any, n: number) => { for (let i = 0; i < n; i++) c.tick(1); c.stop(); };

test('дикого не оседлать; приручённый в седле плывёт, куда смотрит игрок; рывок — раз в 2 секунды; воздух не тратится', () => {
  const { c, got } = make(), e = c.mobs.spawn('nautilus', .5, 5, .5, 0); c.handle({ t: 'player', box: [.2, 5, .2, .8, 6.8, .8], guard: { inv: false, diff: 2, eye: 1.62, look: [0, 0] } });
  assert.equal(c.mobs.use(e, 'saddle'), null); assert.equal(c.mobs.use(e, ''), null);
  for (let i = 0; i < 60 && !e.tame; i++) assert.equal(c.mobs.use(e, 'pufferfish'), 'fed'); assert.ok(e.tame);
  assert.equal(c.mobs.use(e, 'saddle'), 'fed'); assert.equal(c.mobs.use(e, 'iron_horse_armor'), 'ride'); assert.equal(c.mobs.use(e, 'iron_nautilus_armor'), 'fed'); assert.deepEqual(e.guard, [5, 0]);
  e.rider = { fwd: 1, side: 0, yaw: 0, pitch: 0 }; const z = e.z; run(c, 20); assert.ok(e.z > z + 1, 'вперёд'); assert.ok(got.includes('breath_of_the_nautilus'), 'дыхание наутилуса');
  e.rider.pitch = -60; const y = e.y; run(c, 15); assert.ok(e.y > y + .5, 'вверх'); e.rider.fwd = 0; e.rider.pitch = 0; e.rider.yaw = 90; run(c, 40);
  e.rider.jump = 100; run(c, 1); const v = Math.hypot(e.vx, e.vz); assert.ok(e.vx < -.9, 'рывок туда, куда смотрит: ' + v); run(c, 5); e.rider.jump = 100; run(c, 1); assert.ok(Math.hypot(e.vx, e.vz) < v, 'ещё отдыхает');
  e.rider = undefined; assert.equal(c.mobs.use(e, 'shears'), 'shear'); assert.ok(!e.barding && e.saddle); assert.equal(c.mobs.use(e, 'shears'), 'shear'); assert.ok(!e.saddle); c.stop();
});
