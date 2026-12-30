// Память ушедшего куска достаётся следующему, а счёт блоков у нетронутого куска не пересчитывается (World.dropChunk)
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { World, ck } from '../src/core/world/world.ts';
const S = 'minecraft:stone', D = 'minecraft:dirt', pal = ['', S, D], N = 4096;
const count = (w: World) => { const o: Record<string, number> = {}; for (const [, s] of w) o[s] = (o[s] ?? 0) + 1; return o; };
const told = (w: World) => Object.fromEntries(w.pal.map((s, i) => [s, w.cnt[i]]).filter(([s, n]) => s && n));
const put = (w: World, x: number, ls: any[]) => w.putChunk(pal, [x, 0, ls] as any);
test('кусок ушёл — счёт верен, новый на его месте чистый', () => {
  const w = new World(); w.endless = true;
  put(w, 0, [[0, [N, 1]], [1, [100, 2, N - 100, 0]], [2, [N, 0]]]); put(w, 1, [[5, [N, 2]]]);
  w.setId(3, 0, 0, w.id(D)); w.setId(64, 5, 0, 0); assert.deepEqual(told(w), count(w)); // правили
  put(w, 2, [[0, [10, 1, N - 10, 0]]]); w.dropChunk(ck(0, 0)); assert.deepEqual(told(w), count(w)); w.dropChunk(ck(2, 0)); assert.deepEqual(told(w), count(w)); // правленый и нетронутый
  put(w, 3, [[0, [5, 2, N - 5, 0]], [1, [N - 1, 0, 1, 1]]]); assert.equal(w.at(192 + 6, 0, 0), undefined); assert.equal(w.at(192, 1, 0), undefined); assert.equal(w.at(255, 1, 63), S); assert.deepEqual(told(w), count(w));
  put(w, 3, [[0, [N, 1]]]); assert.deepEqual(told(w), count(w)); assert.equal(w.size, 2 * N - 1); // тот же кусок заново
  w.dropChunk(ck(1, 0)); w.dropChunk(ck(3, 0)); assert.equal(w.size, 0); assert.deepEqual(told(w), {});
});
