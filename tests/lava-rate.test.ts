// Случайные тики лавы: когда её много, берём сразу столько клеток, скольким выпал бы жребий. Частота — та же, что у перебора: 3/4096 на клетку за тик
import test from 'node:test'; import assert from 'node:assert/strict'; import { Fluids } from '../src/core/world/fluid.ts';
for (const n of [400, 2000]) test(`лава: ${n} клеток — частота случайных тиков`, () => {
  const f: any = Object.create(Fluids.prototype); let seed = 7, hits = 0; const seen = new Set<number>();
  Object.assign(f, { lava: new Map(), pool: [], poolT: 0, time: 0, molten: () => true, get: () => 'minecraft:lava[level=0]', rnd: () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2 ** 32, lavaTick: (x: number) => { hits++; seen.add(x); } });
  for (let i = 0; i < n; i++) f.lava.set(`${i},0,0`, [i, 0, 0]);
  const T = 20000; for (; f.time < T; f.time++) f.lavaTicks();
  const want = n * T * 3 / 4096; assert.ok(Math.abs(hits / want - 1) < .05, `${hits} вместо ${want | 0}`); assert.equal(seen.size, n);
});
