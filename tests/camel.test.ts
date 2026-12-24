// Верблюд: то, чего нет в сценах mob-camel* (запись игры): верхом — рывок и отдых, лежачего поднимает «вперёд», бег, седло, окно, детёныш лёжа, кадавр
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';

function make() {
  const sent: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => sent.push(m)), w = new World();
  for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) w.set(`${x},10,${z}`, 'minecraft:sandstone[]'.replace('[]', ''));
  c.handle({ t: 'load', world: w.dump(), bes: [] }); c.stop(); return { c, sent };
}
const run = (c: Core, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { c.tick(1); c.stop(); each?.(); } };
const use = (c: Core, id: number, item = '') => { c.handle({ t: 'mobUse', id, item }); c.stop(); };
{ const { c, sent } = make(), e = c.mobs.spawn('camel', 0, 11, 0)!; run(c, 2); use(c, e.id, 'saddle'); assert.ok(e.saddle, 'седло без приручения'); use(c, e.id); assert.ok(e.rider, 'сел');
  const go = (o: object) => { c.handle({ t: 'rideInput', fwd: 0, side: 0, yaw: 0, pitch: 0, ...o }); c.stop(); };
  go({ fwd: 1 }); run(c, 40); let z = e.z; run(c, 20); const walk = e.z - z; go({ fwd: 1, run: true }); run(c, 20); z = e.z; run(c, 20); assert.ok(e.z - z > walk * 1.8, `бегом быстрее: ${walk} и ${e.z - z}`);
  go({ yaw: 180 }); run(c, 30); z = e.z; go({ yaw: 180, jump: 100 }); run(c, 30); assert.ok(z - e.z > 6, 'рывок: ' + (z - e.z)); const at = e.z; go({ yaw: 180, jump: 100 }); run(c, 15); assert.ok(at - e.z < 1, 'второй раз — только отдохнув'); run(c, 20); go({ yaw: 180, jump: 100 }); run(c, 10); assert.ok(at - e.z > 3, 'отдохнул');
  e.kneel = { down: true, t: 60 }; e.tall = Math.fround(.945); z = e.z; run(c, 60); go({ fwd: 1, yaw: 90 }); run(c, 5); assert.equal(e.kneel!.down, false, '«вперёд» поднимает'); const x = e.x; run(c, 30); assert.ok(Math.abs(e.x - x) < .01 && e.tall! > 2.3, 'пока встаёт — стоит на месте'); run(c, 60); assert.ok(x - e.x > 1, 'поехал');
  c.handle({ t: 'stable', id: e.id, open: true }); c.stop(); assert.ok(sent.some(m => m.t === 'gear'), 'окно'); c.handle({ t: 'dismount' }); c.stop(); assert.ok(!e.rider); use(c, e.id, 'shears'); assert.ok(!e.saddle); }
{ const { c } = make(), e = c.mobs.spawn('camel', 0, 11, 0)!; c.mobs.setAge(e, -3); assert.ok(Math.abs(e.tall! - 1.4) < 1e-6); e.kneel = { down: true, t: 90 }; run(c, 5); assert.ok(e.age >= 0 && Math.abs(e.tall! - .945) < 1e-6, 'вырос лёжа'); e.hp = 20; use(c, e.id, 'cactus'); assert.equal(e.hp, 22); assert.ok(e.love > 0); c.mobs.hurt(e, 3, { player: true }); assert.ok(!e.kneel!.down && e.tall! > 2.3, 'ударили — вскочил'); }
{ const { c } = make(), e = c.mobs.spawn('camel_husk', 0, 11, 0)!; run(c, 3); use(c, e.id, 'rabbit_foot'); assert.equal(e.love, 0, 'не размножается'); c.mobs.hurt(e, 99, { player: true }); assert.ok(c.sim.some(i => (i as any).item?.id === 'minecraft:rotten_flesh')); }
console.log('camel ok');
