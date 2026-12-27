// Хранение клеток мира: слои подряд (World.idAt) и метка правки куска
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, ck } from '../src/core/world/world.ts';

test('клетка из слоёв подряд — та же, что из слоёв по высоте: правки, пустые слои, ниже −64, уход куска', () => {
  const w = new World(); let s = 7; const r = (n: number) => (s = s * 16807 % 2147483647) % n, want = new Map<string, number>(), ids = ['', 'minecraft:stone', 'minecraft:dirt'].map(q => w.id(q));
  for (let i = 0; i < 6000; i++) { const x = r(70) - 3, y = [-70, -65, -64, 0, 319, 1000][r(6)], z = r(2), v = ids[r(3)]; w.setId(x, y, z, v); want.set([x, y, z].join(), v); }
  for (const [k, v] of want) { const [x, y, z] = k.split(',').map(Number); assert.equal(w.idAt(x, y, z), v, k); }
  const c = w.chunks.get(ck(0, 0))!, n = c.n; w.setId(5, 0, 0, w.idAt(5, 0, 0) === ids[1] ? ids[2] : ids[1]); assert.notEqual(c.n, n, 'метка правки сменилась');
  w.dropChunk(ck(0, 0)); assert.equal(w.idAt(5, 0, 0), 0); w.setId(5, 0, 0, ids[1]); assert.ok(w.chunks.get(ck(0, 0))!.n > n, 'у нового куска метка новая');
});
