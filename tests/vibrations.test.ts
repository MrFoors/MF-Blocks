// Проверка: npm test — вибрации (core/world/vibrations.ts): радиус, задержка в пути, присед, шерсть; хранитель помнит злость после перезахода
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vibrations, blockNoise, type Ear, type Noise } from '../src/core/world/vibrations.ts';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';

const wool = 'minecraft:white_wool';
function room(blocks: Record<string, string> = {}) {
  let t = 0; const heard: [Noise, number][] = [], v = new Vibrations((x, y, z) => blocks[`${x},${y},${z}`], () => t), ear: Ear = { at: () => [.5, .5, .5], range: 16, gone: () => false, can: () => true, got: w => heard.push([w.ev, t]) };
  v.listen(ear); return { v, heard, run: (n: number) => { while (n--) { t++; v.tick(ear); } } };
}
test('летит по тику на блок; дальше 16 блоков не слышно', () => {
  const a = room(); a.v.post('step', [10.5, .5, .5]); a.run(9); assert.equal(a.heard.length, 0); a.run(1); assert.deepEqual(a.heard, [['step', 10]]);
  const b = room(); b.v.post('explode', [17.5, .5, .5]); b.run(40); assert.equal(b.heard.length, 0);
});
test('из нескольких за тик — ближайшее, поровну — громче', () => {
  const a = room(); a.v.post('explode', [8.5, .5, .5]); a.v.post('step', [3.5, .5, .5]); a.v.post('block_place', [.5, .5, 3.5]); a.run(20); assert.deepEqual(a.heard.map(h => h[0]), ['block_place']);
});
test('присевшего не слышно, но дверь он открывает громко', () => {
  const a = room(); a.v.post('step', [5.5, .5, .5], null, { sneaks: true }); a.v.post('hit_ground', [5.5, .5, .5], null, { sneaks: true }); a.run(20); assert.equal(a.heard.length, 0);
  a.v.post('block_open', [5.5, .5, .5], null, { sneaks: true }); a.run(20); assert.equal(a.heard.length, 1);
});
test('шерсть загораживает; ковёр под ногами глушит, а на пути — нет', () => {
  const wall: Record<string, string> = {}; for (let y = -3; y <= 3; y++) for (let z = -3; z <= 3; z++) wall[`3,${y},${z}`] = wool;
  const a = room(wall); a.v.post('step', [6.5, .5, .5]); a.run(20); assert.equal(a.heard.length, 0);
  const b = room({ '3,0,0': 'minecraft:white_carpet' }); b.v.post('step', [6.5, .5, .5], null, { state: 'minecraft:red_carpet' }); b.run(20); assert.equal(b.heard.length, 0); b.v.post('step', [6.5, .5, .5], null, { state: 'minecraft:moss_carpet' }); b.run(20); assert.equal(b.heard.length, 1);
});
test('блок сменил состояние — что слышно', () => {
  const d = (o: boolean, half = 'lower') => `minecraft:oak_door[facing=east,half=${half},hinge=left,open=${o},powered=false]`;
  assert.equal(blockNoise(d(false), d(true)), 'block_open'); assert.equal(blockNoise(d(true), d(false)), 'block_close'); assert.equal(blockNoise(d(false, 'upper'), d(true, 'upper')), null);
  assert.equal(blockNoise('minecraft:piston[extended=false,facing=up]', 'minecraft:piston[extended=true,facing=up]'), 'block_activate');
});
test('хранитель помнит, на кого злился, после сохранения', () => {
  const env = makeEnv(() => undefined, () => [], () => new Map()); let live: any; const make = () => { const c = new Core(env, m => { if (m.t === 'live') live = m.live; }), w = new World(); for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); return { c, w }; };
  const { c, w } = make(); c.handle({ t: 'load', world: w.dump() }); c.stop(); const cow = c.mobs.spawn('cow', 5.5, 1, 5.5)!, e = c.mobs.spawn('warden', .5, 1, .5)!; c.tick(1); c.stop(); c.mobs.hurt(e, 1, { by: cow.id, dir: [1, 0] }); c.tick(20); c.stop();
  const had = e.mem!.anger; assert.equal(had[0][0], cow.id); assert.ok(had[0][1] > 80); c.handle({ t: 'liveDump' }); c.stop();
  const b = make(); b.c.mobs.spawn('pig', 0, 1, 0); b.c.handle({ t: 'load', world: b.w.dump(), live: JSON.parse(JSON.stringify(live)) } as any); b.c.stop(); const l = b.c.sim as any[], q = l.find(o => o.type === 'warden'), k = l.find(o => o.type === 'cow');
  assert.deepEqual(q.mem.anger[0], [k.id, had[0][1]]); b.c.tick(3); b.c.stop(); assert.equal(q.hp, 499);
});
