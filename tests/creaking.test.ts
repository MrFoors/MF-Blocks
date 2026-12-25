// Скрипун и его сердце: то, чего нет в сценах mob-creaking* (запись игры): день и ночь по настройке, опыт с природного сердца, сохранение мира
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

const HEART = 'minecraft:creaking_heart[axis=y,creaking_heart_state=uprooted,natural=true]', LOG = 'minecraft:pale_oak_log[axis=y]';
function make(night: boolean) {
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => {}) as any, w = new World(); for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) w.set(`${x},0,${z}`, 'minecraft:stone');
  w.set('0,1,0', LOG); w.set('0,2,0', HEART); c.handle({ t: 'load', world: w.dump(), bes: [] }); c.stop(); c.rules.night = night; hero(c); c.handle({ t: 'edit', cells: [['0,3,0', LOG]] }); c.stop(); return c;
}
const hero = (c: any) => c.handle({ t: 'player', box: [5, 1, 5, 5.6, 2.8, 5.6], guard: { inv: false, diff: 2, eye: 1.62, look: [0, 0] } }), run = (c: any, n: number) => { for (let i = 0; i < n; i++) c.tick(1); c.stop(); }, mobs = (c: any) => c.sim.filter((e: any) => e.type === 'creaking' && !e.removed);

test('сердце скрипуна: ночью рождает одного, днём спит и убирает его', () => {
  const c = make(true); run(c, 120); assert.equal(mobs(c).length, 1); assert.deepEqual(mobs(c)[0].heart, [0, 2, 0]); assert.match(c.world.get('0,2,0'), /state=awake/);
  c.rules.night = false; run(c, 60); assert.equal(mobs(c).length, 0); assert.match(c.world.get('0,2,0'), /state=dormant/);
});
test('сломал сердце в выживании: скрипун дёргается и исчезает, опыт — 20–24', () => {
  const c = make(true); run(c, 120); c.handle({ t: 'edit', cells: [['0,2,0', null]], dig: 'diamond_axe' }); c.stop(); assert.equal(mobs(c)[0].hp, 0); const xp = c.sim.filter((e: any) => e.kind === 'xp').reduce((n: number, e: any) => n + e.value * e.count, 0); assert.ok(xp >= 20 && xp <= 24, 'опыт ' + xp); run(c, 60); assert.equal(mobs(c).length, 0);
});
test('после загрузки мира скрипун остаётся при своём сердце', () => {
  const c = make(true); run(c, 120); let live: any; const send = c.send; c.send = (m: any) => { if (m.t === 'live') live = m.live; }; c.handle({ t: 'liveDump' }); c.stop(); c.send = send; live = JSON.parse(JSON.stringify(live));
  const world = c.world.dump(); c.handle({ t: 'load', world, bes: [], live }); c.stop(); c.rules.night = true; hero(c); run(c, 80); assert.equal(mobs(c).length, 1); assert.equal(mobs(c)[0].hp, 1);
});
