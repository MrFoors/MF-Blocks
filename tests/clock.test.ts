// Проверка: npm test — одни часы ядра (Э3, шаг 3): тик мира Level 20 раз в секунду; редстоун, вода и рост — в своих местах тика
// (тики блоков → тики жидкостей → участки), часы идут, пока есть чем заняться, и останавливаются сами.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import type { Event } from '../src/server/protocol.ts';

function mk() {
  const ev: Event[] = [];
  const c = new Core({ boxes: s => collisionOf(s) ?? null, full: s => !/torch|wire|lever|button|door|lamp/.test(s) || /lamp/.test(s), variants: () => new Map(), random: () => .5 }, e => ev.push(e));
  c.handle({ t: 'load', world: new World().dump() });
  const floor: [string, string][] = []; for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) floor.push([`${x},0,${z}`, 'minecraft:stone']);
  c.handle({ t: 'edit', cells: floor }); c.stop();
  return { c, ev };
}

test('часы: один тик мира — время Level идёт, вода и редстоун двигаются вместе', () => {
  const { c } = mk();
  c.handle({ t: 'edit', cells: [['0,1,0', 'minecraft:water[level=0]'], ['5,1,5', 'minecraft:redstone_lamp[lit=false]'], ['6,1,5', 'minecraft:lever[face=floor,facing=north,powered=false]']] }); c.stop();
  const t0 = c.level.time;
  c.tick(10);
  assert.equal(c.level.time, t0 + 10);
  assert.ok(c.world.get('1,1,0')?.startsWith('minecraft:water'), 'вода растеклась за 10 тиков (задержка воды 5)');
  c.handle({ t: 'edit', cells: [['6,1,5', 'minecraft:lever[face=floor,facing=north,powered=true]']] }); c.stop();
  assert.equal(c.world.get('5,1,5'), 'minecraft:redstone_lamp[lit=true]', 'лампа загорается сразу');
  c.handle({ t: 'edit', cells: [['6,1,5', 'minecraft:lever[face=floor,facing=north,powered=false]']] }); c.stop();
  c.tick(3); assert.equal(c.world.get('5,1,5'), 'minecraft:redstone_lamp[lit=true]', 'гаснет не сразу (4 тика)');
  c.tick(2); assert.equal(c.world.get('5,1,5'), 'minecraft:redstone_lamp[lit=false]');
});
test('часы: идут сами, пока течёт вода, и останавливаются, когда всё замерло', async () => {
  const { c, ev } = mk();
  c.handle({ t: 'edit', cells: [['0,1,0', 'minecraft:water[level=0]']] });
  assert.ok(ev.some(e => e.t === 'busy' && e.busy), 'занят — вода течёт');
  const t0 = c.level.time;
  await new Promise(r => setTimeout(r, 400));
  assert.ok(c.level.time - t0 >= 5, 'часы тикают сами (~20 в секунду)');
  for (let i = 0; i < 200 && ev.at(-1)?.t !== 'busy'; i++) await new Promise(r => setTimeout(r, 50));
  const last = [...ev].reverse().find(e => e.t === 'busy');
  assert.ok(last && last.t === 'busy' && !last.busy, 'вода остановилась — часы встали');
  const t1 = c.level.time; await new Promise(r => setTimeout(r, 200)); assert.equal(c.level.time, t1, 'встали');
  c.stop();
});
test('часы: простой засчитывается — время мира и редстоуна шло, пока часы стояли (окно выгорания факела)', () => {
  const { c } = mk(); const t0 = c.level.time, r0 = c.red.time;
  (c as any).idleSince = Date.now() - 1000; // секунду назад всё замерло
  c.handle({ t: 'edit', cells: [['0,1,0', 'minecraft:water[level=0]']] }); c.stop();
  assert.ok(c.level.time - t0 >= 19 && c.level.time - t0 <= 21, 'время мира +20 тиков');
  assert.ok(c.red.time - r0 >= 19, 'время редстоуна тоже');
});
test('часы: простой засчитывается до нажатия — задержка повторителя не «съедается» (дверь пользователя открывается после паузы)', async () => {
  const { readFileSync } = await import('node:fs');
  const { use } = await import('../src/core/world/blocks.ts');
  const sc = JSON.parse(readFileSync(new URL('./scenes/door-user.json', import.meta.url), 'utf8'));
  const c = new Core(makeEnvLike(), () => {}); const w = new World();
  for (const s of sc.setup) { if (s.length === 4) w.set(`${s[0]},${s[1]},${s[2]}`, s[3]); else for (let x = s[0]; x <= s[3]; x++) for (let z = s[2]; z <= s[5]; z++) w.set(`${x},${s[1]},${z}`, s[6]); }
  c.handle({ t: 'load', world: w.dump() }); c.stop();
  const press = () => { const k = '2,102,2'; c.handle({ t: 'edit', cells: [[k, use(c.world.get(k))!]], raw: true }); c.stop(); };
  const settle = () => { for (let i = 0; i < 100 && (c as any).busyAny(); i++) c.tick(1); };
  const doorway = () => ['2,100,1', '3,100,1', '2,101,1', '3,101,1'].map(k => c.world.get(k)?.replace(/\[.*/, '') || 'air');
  press(); settle(); assert.deepEqual(doorway(), Array(4).fill('minecraft:piston_head'), 'закрылась');
  (c as any).idleSince = Date.now() - 3000; // часы стояли 3 секунды
  press(); settle(); assert.deepEqual(doorway(), Array(4).fill('air'), 'открылась после паузы');
});
test('часы на слабом процессоре: тик дороже 50 мс — нажатие ждёт не больше тика, шаги уходят по одному, клиент знает темп', async () => {
  const { c, ev } = mk(); let run = 0, most = 0; const real = c.level.tick.bind(c.level); (c as any).busyAny = () => true;
  c.level.tick = () => { run++; most = Math.max(most, run); const t = performance.now(); while (performance.now() - t < 80); real(); };
  c.handle({ t: 'edit', cells: [['0,1,0', 'minecraft:stone']] }); let worst = 0; const t0 = performance.now();
  while (performance.now() - t0 < 2500) { const t = performance.now(); await new Promise(r => setTimeout(r, 5)); run = 0; worst = Math.max(worst, performance.now() - t); }
  c.stop(); assert.ok(most <= 2, `подряд без перерыва: ${most}`); assert.ok(worst < 250, `нажатие ждало ${Math.round(worst)} мс`);
  const pace = ev.filter(e => e.t === 'pace').at(-1) as any; assert.ok(pace?.ms >= 70 && pace.ms <= 130, `темп ${pace?.ms}`);
});
test('часы: подвисло на полсекунды — догоняет не больше 5 тиков, по одному', async () => {
  const { c } = mk(); (c as any).busyAny = () => true; c.handle({ t: 'edit', cells: [['0,1,0', 'minecraft:stone']] }); await new Promise(r => setTimeout(r, 120));
  const t = performance.now(); while (performance.now() - t < 1000); const a = c.level.time; await new Promise(r => setTimeout(r, 140)); c.stop(); const n = c.level.time - a; assert.ok(n >= 5 && n <= 9, `догнал ${n}`);
});
function makeEnvLike() { return { boxes: (s: string) => collisionOf(s) ?? null, full: (s: string) => !/torch|wire|lever|button|door|repeater|comparator|piston_head|moving_piston/.test(s), variants: () => new Map() }; }
test('компостер на 7 в загруженном мире: через 20 тиков — костная мука (тик «созреть» сохранён в игре вместе с миром)', () => {
  const ev: Event[] = [], w = new World(); w.set('0,0,0', 'minecraft:composter[level=7]');
  const c = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: () => .5 }, e => ev.push(e));
  c.handle({ t: 'load', world: w.dump() }); c.stop();
  c.tick(19); assert.equal(c.world.get('0,0,0'), 'minecraft:composter[level=7]');
  c.tick(1); assert.equal(c.world.get('0,0,0'), 'minecraft:composter[level=8]');
});
test('пауза: мир стоит, а после неё не догоняет', async () => {
  const { c, ev } = mk(), wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  c.handle({ t: 'edit', cells: [['0,1,0', 'minecraft:water[level=0]']] }); await wait(150); assert.ok(c.level.time > 0);
  c.handle({ t: 'pause', on: true }); const t0 = c.level.time, day = c.day.t; await wait(700);
  c.handle({ t: 'edit', cells: [['5,1,5', 'minecraft:stone']] }); await wait(100); // правка сама часы не запускает
  assert.equal(c.level.time, t0, 'часы стоят'); assert.equal(c.day.t, day, 'день стоит');
  c.handle({ t: 'pause', on: false }); await wait(220); const n = c.level.time - t0; assert.ok(n >= 2 && n <= 7, `после паузы — обычным ходом, а не пачкой: ${n}`); c.stop();
  // делать было нечего: до паузы время засчитывается, сама пауза — нет
  const q = mk().c; q.tick(1); (q as any).idleSince = Date.now(); q.handle({ t: 'pause', on: true }); const i0 = q.level.time; await wait(500); q.handle({ t: 'pause', on: false }); q.handle({ t: 'perf' }); assert.ok(q.level.time - i0 <= 1, `простой на паузе не засчитан: ${q.level.time - i0}`); q.stop(); assert.ok(ev.length);
});
