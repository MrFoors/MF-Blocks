// Настоящие чанки из игры: запись по шагам есть и согласована, наша сумма считается так же, как у записывателя. Сборку чанка сверять здесь же (docs/worldgen.md, раздел 7):
// шаг за шагом assert.deepEqual(sums(чанк), запись.fill | material (без жил) | veins | carve), украшения — запись.placed и layers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chunk, Palette } from '../src/core/worldgen/chunk.ts';
import { D, read, sums } from './worldgenData.ts';

const g = read(new URL('real-mixed.json', D)), total = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
test('запись настоящих чанков: шаги согласованы, сумма слоя — та же', () => {
  const c = new Chunk(0, 0, new Palette()); for (let i = 0; i < 256; i++) c.ids[i] = c.pal.id('minecraft:bedrock'); const floor = sums(c).layers[-64]; // самый низ у игры — сплошной бедрок
  for (const { chunk, fill, material, veins, carve } of g.chunks) {
    for (const s of [material, veins, carve]) assert.deepEqual(s.layers[-64], floor, `${chunk}`);
    assert.equal(total(fill.count), total(material.count), `${chunk}: материал не добавляет и не убирает клеток`); assert.equal(total(fill.count), total(veins.count)); assert.ok(total(carve.count) <= total(veins.count)); assert.deepEqual(veins.flow, fill.flow);
    for (const s of [fill, material, veins, carve]) assert.equal(total(s.count), Object.values(s.layers as Record<string, number[]>).reduce((a, l) => a + l[0], 0));
  }
});
