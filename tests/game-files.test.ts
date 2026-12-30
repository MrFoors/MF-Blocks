// Файлы игры пачками (core/assets/bundle.ts): адрес → запись в пачке, кусок общей картинки → обычный PNG
import test from 'node:test'; import assert from 'node:assert/strict';
import { encode, packed } from '../src/core/assets/bundle.ts'; import { decodePNG } from '../src/core/assets/png.ts';
const R = 'https://raw.githubusercontent.com/misode/mcmeta/26.3-';
test('кусок общей картинки — тот же после разбора PNG', async () => { const w = 200, h = 170, data = Uint8Array.from({ length: w * h * 4 }, (_, i) => i * 73 >> 3 & 255), im = await decodePNG(encode({ at: {}, w, data }, [3, 5, 190, 160])); assert.deepEqual([im.w, im.h], [190, 160]); for (let y = 0; y < 160; y++) for (let x = 0; x < 760; x++) assert.equal(im.data[y * 760 + x], data[((y + 5) * w + 3) * 4 + x]); });
test('описания — из пачки одним запросом, нет в игре — null, не скачалась — файл отдельно', async () => {
  const asked: string[] = [], get = async (u: string) => { asked.push(u.slice(R.length)); return u.includes('/tag/') ? new Response('', { status: 503 }) : new Response(JSON.stringify({ 'block/stone': { a: 1 }, plains: { b: 2 }, 'chests/igloo': { c: 3 } })); };
  assert.deepEqual(await packed(R + 'assets/assets/minecraft/models/block/stone.json', get), { a: 1 }); assert.equal(await packed(R + 'assets/assets/minecraft/models/block/nope.json', get), null);
  assert.deepEqual(await packed(R + 'data/data/minecraft/worldgen/biome/plains.json', get), { b: 2 }); assert.deepEqual(await packed(R + 'data/data/minecraft/loot_table/chests/igloo.json', get), { c: 3 });
  assert.deepEqual(asked, ['summary/assets/model/data.min.json', 'summary/data/worldgen/biome/data.min.json', 'summary/data/loot_table/data.min.json']);
  assert.equal(await packed(R + 'data/data/minecraft/tags/block/logs.json', get), undefined); assert.equal(await packed(R + 'data/data/minecraft/structure/igloo/top.nbt', get), undefined); assert.equal(await packed('models/book.json', get), undefined);
});
