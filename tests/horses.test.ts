// Лошади (5е): яйцо, корм, приручение верхом, седло и броня, езда и прыжок, слезание, сохранение. Поведение без всадника сверено с записью игры (сцены mob-horse*, mob-foal, mob-mule);
// управление всадником игра считает на клиенте, в сцену его не записать — здесь числа выведены из кода игры (AbstractHorse.getRiddenInput, executeRidersJump, LivingEntity.travel).
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { World } from '../src/core/world/world.ts';
import { inherit, push } from '../src/core/entity/animal/horse.ts';

const make = (live?: any) => {
  const sent: any[] = [], c = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map() }, m => sent.push(m)), w = new World();
  for (let x = -8; x <= 8; x++) for (let z = -8; z <= 90; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); c.handle({ t: 'load', world: w.dump(), live }); c.stop();
  const stand = (x = 5.5, z = .5) => { c.handle({ t: 'player', box: [x - .3, 1, z - .3, x + .3, 2.8, z + .3], guard: { inv: true, diff: 2, eye: 1.62 } }); c.stop(); }; stand();
  const clear = () => { sent.length = 0; (c as any).fx = []; };
  const tick = (n = 1, f?: () => void) => { for (let i = 0; i < n; i++) { c.tick(1); f?.(); } c.stop(); }, use = (e: any, item: string) => { clear(); c.handle({ t: 'mobUse', id: e.id, item }); c.stop(); return sent.find(m => m.t === 'mobUsed')?.what; };
  const sounds = () => sent.filter(m => m.t === 'fx').flatMap(m => m.list).concat((c as any).fx).filter(f => f[0] === 'sound').map(f => f[4]);
  return { c, sent, clear, stand, tick, use, sounds, go: (a: any) => { c.handle({ t: 'rideInput', fwd: 0, side: 0, yaw: 0, ...a }); c.stop(); }, spawn: (type = 'horse', x = .5, y = 1, z = .5) => c.mobs.spawn(type, x, y, z)! as any };
};
const near = (a: number, b: number, m: string, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${m}: ${a} ≠ ${b}`);

{ // яйцо: здоровье 15…30, окрас, отметины; у осла скорость и прыжок свои, постоянные; жеребёнок яйцом
  const { c, use } = make(), eggs: any[] = []; for (let i = 0; i < 60; i++) { c.handle({ t: 'egg', type: 'horse', k: '0,0,0', d: [0, 1, 0] }); const e = c.sim[c.sim.length - 1] as any; eggs.push(e); c.sim.pop(); } c.stop();
  for (const e of eggs) { assert.ok(e.hp >= 15 && e.hp <= 30 && e.hp === e.full); assert.ok(e.speed >= .1125 && e.speed <= .3376); assert.ok(e.leap >= .4 && e.leap <= 1); }
  assert.ok(new Set(eggs.map(e => e.skin)).size >= 6 && new Set(eggs.map(e => e.marks)).size === 5);
  c.handle({ t: 'egg', type: 'donkey', k: '0,0,0', d: [0, 1, 0] }); const d = c.sim[c.sim.length - 1] as any; assert.ok(d.hp <= 30 && d.speed === undefined); assert.equal(use(d, 'donkey_spawn_egg'), 'egg'); assert.ok((c.sim[c.sim.length - 1] as any).age < 0); c.stop();
}
{ // наследование: середина при среднем случайном, за краем — отражается
  near(inherit(15, 30, [15, 30], () => .5), 22.5, 'середина'); near(inherit(30, 30, [15, 30], () => 1), 27.75, 'отражение'); near(inherit(53, 15, [15, 30], () => .5), 22.5, 'сначала — в границы');
}
{ // ввод: вперёд 0.98; наискосок обе по 0.7071; полусила
  near(push(1, 0)[0], .98, 'вперёд'); near(push(1, 1)[0], Math.SQRT1_2, 'наискосок'); near(push(.5, 0)[0], .49, 'джойстик вполсилы'); assert.deepEqual(push(0, 0), [0, 0]);
}
{ // не приручена: предмет — злится, пустая рука — сел; носится, сбрасывает (место — сбоку) и в конце концов приручается
  const { sent, tick, use, spawn, sounds } = make(), h = spawn(); tick(5); assert.equal(use(h, 'stick'), 'sit'); assert.ok(sounds().includes('entity.horse.angry')); assert.equal(use(h, 'saddle'), 'sit'); assert.ok(!h.saddle);
  let rides = 0, bucked = 0; for (let i = 0; i < 80 && !h.tame; i++) { h.x = .5; h.z = .5; assert.equal(use(h, ''), 'ride'); assert.ok(h.rider); rides++; for (let n = 0; n < 3000 && h.rider && !h.tame; n++) tick(); if (!h.rider) { bucked++; assert.equal(h.temper, bucked * 5); assert.ok(sent.some(m => m.t === 'teleport')); } }
  assert.ok(h.tame, 'приручена'); assert.equal(rides, bucked + 1);
}
{ // седло и езда: установившаяся скорость — 0.98 · s / (1 − 0.546) за тик; назад — четверть, вбок — половина
  const { c, sent, clear, tick, use, spawn, go, sounds } = make(), h = spawn(); tick(3); h.tame = true; assert.equal(use(h, 'saddle'), 'fed'); assert.ok(sounds().includes('entity.horse.saddle')); assert.equal(use(h, ''), 'ride'); const s = Math.fround(.225), top = .98 * s / (1 - .546);
  go({ fwd: 1 }); clear(); tick(40); let z = h.z; tick(); near(h.z - z, top, 'вперёд', 1e-4); near(h.x, .5, 'прямо'); assert.ok(sounds().includes('entity.horse.gallop'), 'галоп');
  go({ fwd: -1 }); tick(40); z = h.z; tick(); near(z - h.z, top / 4, 'назад', 1e-4); go({ side: 1 }); tick(20); const x = h.x; tick(); near(h.x - x, top / 2, 'влево', 1e-4);
  go({ yaw: 90, pitch: 30 }); tick(); assert.deepEqual([h.rot, h.yaw, h.head, h.pitch], [90, 90, 90, 15], 'поворот за всадником');
  // прыжок: полный заряд — 0.7 вверх; высота — сумма v, v ← (v − 0.08) · 0.98; слабый (0) — 0.4 от силы
  const high = (v: number) => { let y = 0; while (v > 0) { y += v; v = (v - .08) * Math.fround(.98); } return y; }, leap = (jump: number) => { go({ jump }); let top = 0; clear(); tick(40, () => { top = Math.max(top, h.y - 1); }); return top; };
  go({}); tick(40); near(leap(100), high(Math.fround(.7)), 'полный прыжок'); assert.ok(sounds().includes('entity.horse.jump') && sounds().includes('entity.horse.land')); near(leap(0), high(Math.fround(.28)), 'слабый прыжок'); near(leap(45), high(Math.fround(.42)), 'половина'); assert.equal(h.hp, 53, 'сама не ушиблась');
  // вперёд с прыжком — толчок 0.4 по взгляду
  h.x = .5; h.z = 1; go({ fwd: 1, yaw: 0 }); tick(20); const vz = h.vz; go({ fwd: 1, yaw: 0, jump: 100 }); tick(); near(h.vz - vz, .4 * .546, 'толчок вперёд', 1e-4);
  // слез: справа от лошади (поворот + 90°: юг → запад), дальше полуширин
  tick(30); h.x = .5; h.z = .5; go({}); tick(30); clear(); c.handle({ t: 'dismount' }); c.stop(); const at = sent.find(m => m.t === 'teleport').pos; near(at[0], h.x - (Math.fround(1.3964844) + .6) / 2, 'справа', 1e-4); near(at[1], 1, 'на землю'); assert.ok(!h.rider);
  // справа стена — слезает влево
  for (const y of [1, 2, 3, 4]) for (let z = -3; z <= 4; z++) c.world.set(`-1,${y},${z}`, 'minecraft:stone'); h.x = .75; h.z = .5; assert.equal(use(h, ''), 'ride'); clear(); c.handle({ t: 'dismount' }); c.stop(); assert.ok(sent.find(m => m.t === 'teleport').pos[0] > h.x + .9, 'стена — на другую сторону');
}
{ // упала с всадником: ей (h − 6) / 2, ему — h − 3; умерла под всадником — слез; седло и броня выпали
  const { c, sent, clear, tick, use, spawn } = make(), h = spawn('horse', .5, 13); h.tame = h.saddle = true; assert.equal(use(h, 'iron_horse_armor'), 'fed'); assert.equal(use(h, ''), 'ride'); c.rules.drops = true; clear(); let least = h.hp; tick(60, () => { least = Math.min(least, h.hp); }); assert.equal(least, 50); h.hp = 50; /* изредка подлечивается сама */ assert.equal(sent.find(m => m.t === 'rideFell')?.dmg, 9);
  c.handle({ t: 'mobHit', id: h.id, dmg: 10, pos: [h.x, 1, h.z + 2] }); near(h.hp, Math.fround(50 - 10 * (1 - 1 / 25)), 'броня: 5 очков, но не меньше пятой части', 1e-4); tick(20); c.handle({ t: 'mobHit', id: h.id, dmg: 500, pos: [h.x, 1, h.z + 2] }); tick(25); assert.ok(h.removed && !h.rider); assert.ok(sent.some(m => m.t === 'teleport'));
  const drops = JSON.stringify(c.sim.filter(e => e.kind === 'item').map((e: any) => e.item.id)); assert.match(drops, /minecraft:saddle/); assert.match(drops, /minecraft:iron_horse_armor/);
}
{ // ножницы снимают броню, потом седло; ослу броня не подходит; мул не размножается
  const { c, tick, use, spawn } = make(), h = spawn(), d = spawn('donkey', 3.5), m = spawn('mule', -3.5); for (const e of [h, d, m]) e.tame = e.saddle = true; assert.equal(use(h, 'diamond_horse_armor'), 'fed'); assert.equal(use(h, 'shears'), 'shear'); assert.ok(!h.barding && !h.guard && h.saddle); assert.equal(use(h, 'shears'), 'shear'); assert.ok(!h.saddle);
  assert.equal(use(d, 'iron_horse_armor'), 'ride'); assert.ok(!d.barding); c.handle({ t: 'dismount' }); assert.equal(use(m, 'golden_carrot'), 'fed'); assert.equal(use(d, 'golden_carrot'), 'fed'); tick(200); assert.equal(c.sim.filter(e => e.kind === 'mob').length, 3, 'мул не размножается');
}
{ // перезаход: нрав, седло, окрас, сила — на месте, всадника нет
  const { c, sent, use, spawn } = make(), h = spawn(); Object.assign(h, { tame: true, saddle: true, skin: 'gray', marks: 'whitedots', temper: 35, full: 20, hp: 17, speed: .3, leap: .9 }); use(h, ''); c.handle({ t: 'liveDump' }); c.stop(); const live = JSON.parse(JSON.stringify(sent.pop().live)), q = make(live), e = q.c.sim.find(e => e.kind === 'mob') as any;
  for (const k of ['tame', 'saddle', 'skin', 'marks', 'temper', 'full', 'hp', 'speed', 'leap']) assert.equal(e[k], h[k], k); assert.ok(!e.rider); q.tick(); assert.ok(q.c.mobs.pack(e)[13] === 'gray:whitedots:1:1::');
}
{ // окно: не приручена — нет; седло и броня из слотов; далеко, погибла — закрылось; сундук только у осла и мула, вещи — с компонентами, сохраняются и выпадают
  const { c, sent, clear, stand, tick, use, spawn, sounds } = make(), h = spawn(), say = (e: any, a: any) => { c.handle({ t: 'stable', id: e.id, ...a }); c.stop(); }, gear = () => sent.filter(m => m.t === 'gear').at(-1), M = (id: string, count = 1, components?: unknown) => ({ id: 'minecraft:' + id, count, ...(components ? { components } : {}) });
  stand(2.5); tick(2); clear(); say(h, { open: true }); assert.equal(gear(), undefined); h.tame = true; say(h, { slot: 0, it: M('saddle') }); assert.ok(!h.saddle, 'окно закрыто'); say(h, { open: true }); assert.deepEqual(gear().gear, { saddle: false, barding: '', pack: null, room: 15 });
  say(h, { slot: 1, it: M('saddle') }); assert.ok(!h.barding); say(h, { slot: 0, it: M('saddle') }); say(h, { slot: 1, it: M('iron_horse_armor') }); assert.deepEqual([h.saddle, h.barding, h.guard], [true, 'iron', [5, 0]]); assert.ok(sounds().includes('entity.horse.saddle') && sounds().includes('entity.horse.armor')); say(h, { slot: 1, it: null }); assert.deepEqual([h.barding, h.guard], [undefined, undefined]);
  say(h, { slot: 2, it: M('dirt') }); assert.ok(!h.pack); assert.notEqual(use(h, 'chest'), 'fed', 'на лошадь сундук не вешают'); h.rider = undefined; stand(40.5); tick(1); assert.equal(gear().gear, undefined, 'далеко'); stand(2.5);
  const d = spawn('donkey', .5, 1, 4.5); d.tame = true; assert.equal(use(d, 'chest'), 'fed'); assert.ok(sounds().includes('entity.donkey.chest')); say(d, { open: true }); assert.deepEqual(gear().gear.pack, []); say(d, { slot: 16, it: M('diamond', 5) }); say(d, { slot: 2, it: M('potion', 1, { x: 1 }) }); say(d, { slot: 1, it: M('iron_horse_armor') }); say(d, { slot: 17, it: M('dirt') }); assert.ok(!d.barding);
  assert.deepEqual(d.pack, [{ Slot: 0, ...M('potion', 1, { x: 1 }) }, { Slot: 14, ...M('diamond', 5) }]); c.handle({ t: 'liveDump' }); c.stop(); const live = JSON.parse(JSON.stringify(sent.filter(m => m.t === 'live').at(-1).live)); assert.deepEqual((make(live).c.sim.find((e: any) => e.type === 'donkey') as any).pack, d.pack, 'сохранилось');
  clear(); c.mobs.hurt(d, 1000); tick(1); const got = c.sim.filter(e => e.kind === 'item').map((e: any) => JSON.stringify(e.item)); for (const it of [M('potion', 1, { x: 1 }), M('diamond', 5), M('chest')]) assert.ok(got.includes(JSON.stringify(it)), it.id); assert.equal(gear().gear, undefined);
}
console.log('ok — лошади'); process.exit(0);
