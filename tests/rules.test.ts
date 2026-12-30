// Правила игры и что правила меняют у игрока и в ядре
import test from 'node:test'; import assert from 'node:assert/strict';
import { GAME_RULES, LIVE, changed, parseRule, ruleOf } from '../src/core/world/rules.ts';
import { Life } from '../src/core/player/life.ts';

test('правила: значения по умолчанию, пределы, хранится только изменённое', () => {
  assert.equal(ruleOf(undefined, 'keep_inventory'), false); assert.equal(ruleOf(undefined, 'fire_spread_radius_around_player'), 128); assert.equal(ruleOf({ random_tick_speed: 0 }, 'random_tick_speed'), 0);
  assert.equal(parseRule('random_tick_speed', '100'), 100); assert.equal(parseRule('random_tick_speed', '-1'), null); assert.equal(parseRule('fire_spread_radius_around_player', '-1'), -1); assert.equal(parseRule('advance_time', '1'), null); assert.equal(parseRule('advance_time', 'false'), false); assert.equal(parseRule('nope', 'true'), null);
  assert.deepEqual(changed({ advance_time: true, raids: false, random_tick_speed: 3 }), { raids: false }); for (const id of LIVE) assert.ok(GAME_RULES.some(r => r[0] === id), id);
});
test('раны и здоровье — по правилам', () => {
  const off = new Set<string>(), l = new Life(); l.rule = id => !off.has(id);
  for (const [id, src] of [['fall_damage', 'fall'], ['fire_damage', 'lava'], ['drowning_damage', 'drown'], ['freeze_damage', 'freeze']] as const) { off.add(id); assert.equal(l.hurt(src, 3), false, id); assert.equal(l.hp, 20); off.delete(id); assert.equal(l.hurt(src, 3), true, id); l.hp = 20; l.cooldown = 0; }
  l.hp = 10; l.food = 20; l.sat = 5; off.add('natural_health_regeneration'); for (let i = 0; i < 100; i++) l.foodTick(); assert.equal(l.hp, 10); off.clear(); for (let i = 0; i < 20; i++) l.foodTick(); assert.ok(l.hp > 10);
});
