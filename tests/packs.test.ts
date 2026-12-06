import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conflicts, merge, touchesBlocks } from '../src/core/assets/packs.ts';

const f = (...ps: string[]) => new Map(ps.map(p => [p, async () => new Blob([p])]));
test('паки: верхний главный, ручной выбор, конфликты, «нет блоков»', () => {
  const A = { id: 'A', files: f('textures/block/glass.png', 'textures/block/dirt.png', 'models/block/x.json') };
  const B = { id: 'B', files: f('textures/block/dirt.png', 'textures/block/stone.png') };
  const m = merge([A, B]);
  assert.equal(m.get('textures/block/dirt.png')![1], 'A'); // A выше в списке
  assert.equal(m.get('textures/block/stone.png')![1], 'B'); // меняет только B — берём из B
  assert.equal(m.get('textures/block/glass.png')![1], 'A');
  assert.equal(merge([A, B], { 'textures/block/dirt.png': 'B' }).get('textures/block/dirt.png')![1], 'B'); // выбрал вручную
  assert.equal(merge([A], { 'textures/block/dirt.png': 'B' }).get('textures/block/dirt.png')![1], 'A'); // пак выключен — выбор не действует
  assert.deepEqual(conflicts([A, B]), [['textures/block/dirt.png', ['A', 'B']]]);
  assert.ok(touchesBlocks(A.files.keys()));
  assert.ok(!touchesBlocks(['textures/entity/pig.png', 'sounds.json']));
});
