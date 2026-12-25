// Стрелка компаса и часов (render/item/needle.ts), привязка к магнетиту — в названии и обратно
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Wobbler, bearing, facing, frameOf, model } from '../src/render/item/needle.ts';
import { sunAngle } from '../src/core/world/day.ts';

const at = (yaw: number, x: number, z: number) => { const w = new Wobbler(.8); for (let i = 0; i < 400; i++) w.tick(facing(yaw)); return model('compass', frameOf(bearing(x, z) + w.turn, 32)); };
test('цель прямо по взгляду — нулевой кадр (compass_16, стрелка вверх), сзади — вниз, сбоку — вбок', () => { // yaw 0 — юг (+z), запад — справа
  assert.equal(at(0, 0, 10), 'compass_16'); assert.equal(at(180, 0, -10), 'compass_16'); assert.equal(at(90, -10, 0), 'compass_16'); assert.equal(at(0, 0, -10), 'compass_00'); assert.equal(at(0, -10, 0), 'compass_24'); assert.equal(at(0, 10, 0), 'compass_08');
});
test('стрелка не скачет, а качается к цели', () => { const w = new Wobbler(.8), a = w.tick(.4), b = w.tick(.4); assert.ok(a > 0 && a < .05 && b > a); });
test('часы: полдень и полночь', () => { const f = (t: number) => model('clock', frameOf(sunAngle(t) / 360, 64)); assert.equal(f(6000), 'clock_00'); assert.equal(f(18000), 'clock_32'); });
