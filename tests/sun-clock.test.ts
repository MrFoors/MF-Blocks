// Часы неба: ядро то успевает, то нет — время на экране не прыгает и назад не идёт, а с ядром сходится
import test from 'node:test';
import assert from 'node:assert/strict';
import { SunClock } from '../src/client/sunClock.ts';

test('темп ядра скачет — время идёт ровно и сходится с ядром', () => {
  const c = new SunClock(); let now = 0, core = 5000, beat = 50, was = 0, worst = 0; c.set(core, true, now, beat); was = c.now(now, beat);
  for (let i = 1; i < 6000; i++) { now += 16; if (i % 45 === 0) beat = beat === 50 ? 62 : 50; core += 16 / 56; if (i % 625 === 0) c.set(core, true, now, beat); const t = c.now(now, beat); assert.ok(t >= was, 'назад'); worst = Math.max(worst, t - was); was = t; }
  assert.ok(worst < .6, 'скачок ' + worst); assert.ok(Math.abs(was - core) < 10, 'разошлись на ' + (was - core));
});
test('переставили часы — сразу; остановили и пауза — стоит', () => {
  const c = new SunClock(); assert.equal(c.set(1000, true, 0, 50), true); assert.equal(c.set(1010, true, 100, 50), false); assert.equal(c.set(18000, true, 200, 50), true); assert.equal(c.now(200, 50), 18000); assert.equal(c.now(200, 50), 18000);
  assert.equal(c.set(18003, false, 300, 50), true); assert.equal(c.now(9000, 50), 18003); assert.equal(c.set(18003, true, 9000, 50), true); assert.equal(c.now(9100, 50), 18005);
});
