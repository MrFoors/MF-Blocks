// Настоящие чанки из игры: запись по шагам есть и согласована, наша сумма считается так же, как у записывателя. Сборку чанка сверять здесь же (docs/worldgen.md, раздел 7):
// шаг за шагом assert.deepEqual(sums(чанк), запись.fill | material (без жил) | veins | carve), украшения — запись.placed и layers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chunk, Palette, Region } from '../src/core/worldgen/chunk.ts';
import { Terrain } from '../src/core/worldgen/terrain.ts';
import { Decorator, UNDER } from '../src/core/worldgen/features.ts';
import { Lands } from '../src/core/worldgen/endless.ts';
import { Surface, loadRules } from '../src/core/worldgen/surface.ts';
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
  const files = (p: string) => gameFile('worldgen/' + p); let w: Terrain, s: Surface; try { const r = await loadRules(files); w = await Terrain.load(BigInt(g.seed), files, r.parts, r.noises); s = new Surface(w.density, r, w.settings, {}, { type: 'sequence', sequence: ['bedrock_floor', 'overworld/underground'] }); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const pal = new Palette(), plain = (v: any) => JSON.parse(JSON.stringify(v)); let ms = 0;
  for (const { chunk, fill, material } of g.chunks) { const c = new Chunk(chunk[0], chunk[1], pal), t0 = performance.now(); w.fill(c); ms += performance.now() - t0; assert.deepEqual(plain(sums(c)), fill, `${chunk}: заполнение`); s.build(c, w.stone); assert.deepEqual(plain(sums(c)), material, `${chunk}: материал`); }
  console.log(`# ${Math.round(ms / g.chunks.length)} мс на чанк`);
});
test('жилы, туннели поверх них и украшения — как в игре, все девять чанков', async t => {
  const seed = BigInt(g.seed); let w: Lands, dec: Decorator; try { w = await Lands.load(seed, gameFile, 1); dec = await Decorator.load(['plains'], gameFile, UNDER); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const { pal } = w, plain = (o: any) => JSON.parse(JSON.stringify(o)), all = new Map<string, Chunk>(), steps = new Map<string, any>(); const t0 = performance.now();
  const chunk = (x: number, z: number) => { const key = x + ',' + z; let c = all.get(key); if (c) return c; const own = g.chunks.some((q: any) => q.chunk.join() === key), s: any = {}; c = w.chunk(x, z, undefined, own ? (n, c) => { s[n] = plain(sums(c)); } : undefined); all.set(key, c); if (own) steps.set(key, s); return c; };
  for (const { chunk: [x, z], veins, carve } of g.chunks) { chunk(x, z); const s = steps.get(x + ',' + z); assert.deepEqual(s.surface, veins, `${x},${z}: жилы`); assert.deepEqual(s.carve, carve, `${x},${z}: туннели`); }
  for (const { chunk: [cx, cz], placed } of g.chunks) { const r = new Region(seed, cx, cz, chunk), got = placedOf(dec, r, ['plains'], pal, chunk); assert.deepEqual(got, placed, `${cx},${cz}: украшения`); }
  console.log(`# вместе со сверкой: ${Math.round((performance.now() - t0) / all.size)} мс на чанк`);
});
