// Своя пышная листва: сколько плоскостей и куда они не лезут
import test from 'node:test';
import assert from 'node:assert/strict';
import { lush } from '../src/render/lushShape.ts';

const get = (x: number, open: number, busy: number[] = []) => { const out: { p: number[], u: number[], d: number, spare: boolean }[] = []; lush(1, x, 64, 5, open, (d, e) => d === e && busy.includes(d), q => out.push({ p: [...q.p], u: [...q.u], d: q.d, spare: q.spare })); return out; };
const far = (q: { p: number[] }, axis: number, s: number) => Math.max(...[0, 1, 2, 3].map(v => q.p[v * 3 + axis] * s));

test('плоскости листвы', () => {
  for (let x = 0; x < 300; x++) {
    const all = get(x, 63); assert.equal(all.length, 2); assert.equal(all.filter(q => q.spare).length, 1, 'вдали остаётся одна'); for (const q of all) { assert.ok(far(q, 1, 1) > .9 && far(q, 1, -1) > .9); assert.ok(q.d < 2 || q.d > 3, 'свет — по боку'); for (const u of q.u) assert.ok(u >= 0 && u <= 1); }
    for (let d = 0; d < 6; d++) assert.deepEqual(get(x, 1 << d).map(q => q.spare), [false], 'наружу одна грань — одна плоскость');
    for (let d = 0; d < 6; d++) for (const q of get(x, 63, [d])) { // в занятую сторону — не дальше края блока
      const side = d < 2 ? 0 : d < 4 ? 1 : 2, over = far(q, side, d & 1 ? -1 : 1); assert.ok(over < .53, `${d}: ${over}`); }
  }
});
