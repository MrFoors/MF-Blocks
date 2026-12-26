import test from 'node:test';
import assert from 'node:assert/strict';
import { tpTo } from '../src/core/player/tp.ts';

test('/tp: координаты — как в игре', () => {
  const at = [10.3, 64, -5.7], tp = (s: string) => tpTo(s.split(' '), at);
  assert.deepEqual(tp('100 70 -200'), [100.5, 70, -199.5]); assert.deepEqual(tp('100.0 70.5 -200.25'), [100, 70.5, -200.25]); assert.deepEqual(tp('~ ~10 ~'), [10.3, 74, -5.7]); assert.deepEqual(tp('~-1.5 0 0'), [8.8, 0, .5]);
  for (const s of ['1 2', '1 2 3 4', 'a 2 3', '1 - 3', '^ ^ ^5', '. 1 1']) assert.equal(tp(s), 'args', s);
  assert.equal(tp('3000000 70 0'), 'far'); assert.equal(tp('0 70 -2000001'), 'far');
});
