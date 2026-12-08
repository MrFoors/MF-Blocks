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
