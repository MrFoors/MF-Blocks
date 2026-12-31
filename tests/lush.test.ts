// Своя пышная листва: сколько полосок и куда они не лезут
import test from 'node:test';
import assert from 'node:assert/strict';
import { lush } from '../src/render/lushShape.ts';

const get = (x: number, open: number, busy: number[] = []) => { const out: { p: number[], u: number[], n: number[], d: number, spare: boolean }[] = []; lush(1, x, 64, 5, open, d => busy.includes(d), q => out.push({ p: [...q.p], u: [...q.u], n: [...q.n], d: q.d, spare: q.spare })); return out; };

test('бахрома листвы', () => {
  for (let x = 0; x < 300; x++) for (let open = 0; open < 64; open += 7) {
    const all = get(x, open, [2]);
    for (let d = 0; d < 6; d++) {
      const mine = all.filter(q => q.d === d); assert.deepEqual(mine.map(q => q.spare), open >> d & 1 && d !== 2 ? [false, true] : [], 'две на открытой грани, вдали одна; в занятую сторону — ничего');
      const axis = d >> 1, s = d & 1 ? -1 : 1;
      for (const q of mine) { assert.equal(q.n[axis], 0, 'стоит на грани ребром'); for (const u of q.u) assert.ok(u >= 0 && u <= 1);
        for (let v = 0; v < 4; v++) for (let a = 0; a < 3; a++) { const p = q.p[v * 3 + a]; if (a === axis) assert.ok(p * s === .5 || p * s === 1); else assert.ok(Math.abs(p) < .5, 'не дальше края блока'); assert.equal(Math.floor(p - (a === axis ? s * .75 : 0) + .5) + 0, 0, 'шейдер узнаёт блок по любому углу'); } }
    }
  }
});
