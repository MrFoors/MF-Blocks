// Настоящие чанки из игры: запись по шагам есть и согласована, наша сумма считается так же, как у записывателя. Сборку чанка сверять здесь же (docs/worldgen.md, раздел 7):
// шаг за шагом assert.deepEqual(sums(чанк), запись.fill | material (без жил) | veins | carve), украшения — запись.placed и layers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chunk, Palette } from '../src/core/worldgen/chunk.ts';
import { Carvers } from '../src/core/worldgen/carver.ts';
import { Terrain } from '../src/core/worldgen/terrain.ts';
import { D, gameFile, read, sums } from './worldgenData.ts';

const g = read(new URL('real-mixed.json', D)), total = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
test('запись настоящих чанков: шаги согласованы, сумма слоя — та же', () => {
  const c = new Chunk(0, 0, new Palette()); for (let i = 0; i < 256; i++) c.ids[i] = c.pal.id('minecraft:bedrock'); const floor = sums(c).layers[-64]; // самый низ у игры — сплошной бедрок
  for (const { chunk, fill, material, veins, carve } of g.chunks) {
    for (const s of [material, veins, carve]) assert.deepEqual(s.layers[-64], floor, `${chunk}`);
    assert.equal(total(fill.count), total(material.count), `${chunk}: материал не добавляет и не убирает клеток`); assert.equal(total(fill.count), total(veins.count)); assert.ok(total(carve.count) <= total(veins.count)); assert.deepEqual(veins.flow, fill.flow);
    for (const s of [fill, material, veins, carve]) assert.equal(total(s.count), Object.values(s.layers as Record<string, number[]>).reduce((a, l) => a + l[0], 0));
  }
});
test('толща, вода и лава, бедрок и сланец — как в игре, каждая клетка', async t => {
  let w: Terrain; try { w = await Terrain.load(BigInt(g.seed), p => gameFile('worldgen/' + p)); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const pal = new Palette(), plain = (v: any) => JSON.parse(JSON.stringify(v)); let ms = 0;
  for (const { chunk, fill, material } of g.chunks) { const c = new Chunk(chunk[0], chunk[1], pal), t0 = performance.now(); w.fill(c); ms += performance.now() - t0; assert.deepEqual(plain(sums(c)), fill, `${chunk}: заполнение`); w.material(c); assert.deepEqual(plain(sums(c)), material, `${chunk}: материал`); }
  console.log(`# ${Math.round(ms / g.chunks.length)} мс на чанк`);
});
test('туннели поверх толщи — как в игре', async t => {
  let w: Terrain, k: Carvers; try { w = await Terrain.load(BigInt(g.seed), p => gameFile('worldgen/' + p)); k = await Carvers.load(['plains'], gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  let n = 0; for (const { chunk: [cx, cz], material, veins, carve } of g.chunks) { try { assert.deepEqual(material, veins); } catch { continue; } // жил у нас пока нет: только чанки, где их нет и в игре
    const c = new Chunk(cx, cz, new Palette()), a = w.fill(c); w.material(c); w.carve(c, k.mask(BigInt(g.seed), cx, cz, () => 'plains'), a); assert.deepEqual(JSON.parse(JSON.stringify(sums(c))), carve, `${cx},${cz}`); n++; }
  assert.equal(n, 5);
});
