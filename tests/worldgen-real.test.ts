// Настоящие чанки из игры: запись по шагам есть и согласована, наша сумма считается так же, как у записывателя. Сборку чанка сверять здесь же (docs/worldgen.md, раздел 7):
// шаг за шагом assert.deepEqual(sums(чанк), запись.fill | material (без жил) | veins | carve), украшения — запись.placed и layers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chunk, Palette, Region } from '../src/core/worldgen/chunk.ts';
import { Carvers } from '../src/core/worldgen/carver.ts';
import { Terrain } from '../src/core/worldgen/terrain.ts';
import { Decorator } from '../src/core/worldgen/features.ts';
import { Veins } from '../src/core/worldgen/vein.ts';
import { D, gameFile, placedOf, read, sums } from './worldgenData.ts';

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
test('жилы, туннели поверх них и украшения — как в игре, все девять чанков', async t => {
  const files = (p: string) => gameFile('worldgen/' + p), seed = BigInt(g.seed); let w: Terrain, k: Carvers, v: Veins, dec: Decorator;
  try { v = await Veins.load(files); w = await Terrain.load(seed, files, v.parts); k = await Carvers.load(['plains'], gameFile); dec = await Decorator.load(['plains'], gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const pal = new Palette(), plain = (o: any) => JSON.parse(JSON.stringify(o)), all = new Map<string, Chunk>(), steps = new Map<string, any>(); let ms = 0;
  const chunk = (x: number, z: number) => { const key = x + ',' + z; let c = all.get(key); if (c) return c; all.set(key, c = new Chunk(x, z, pal)); const a = w.fill(c), t0 = performance.now(); w.material(c, v.at(w, c)); ms += performance.now() - t0; const own = g.chunks.some((q: any) => q.chunk.join() === key), veins = own && plain(sums(c)); w.carve(c, k.mask(seed, x, z, () => 'plains'), a); if (own) steps.set(key, { veins, carve: plain(sums(c)) }); c.freeze(); return c; };
  for (const { chunk: [x, z], veins, carve } of g.chunks) { chunk(x, z); const s = steps.get(x + ',' + z); assert.deepEqual(s.veins, veins, `${x},${z}: жилы`); assert.deepEqual(s.carve, carve, `${x},${z}: туннели`); }
  for (const { chunk: [cx, cz], placed } of g.chunks) { const r = new Region(seed, cx, cz, chunk), got = placedOf(dec, r, ['plains'], pal, chunk); assert.deepEqual(got, placed, `${cx},${cz}: украшения`); }
  console.log(`# жилы и материал: ${Math.round(ms / all.size)} мс на чанк`);
});
