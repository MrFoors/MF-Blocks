// Свет за окном точного света — по столбцам (render/litCols.ts): под кроной и навесом столько, сколько есть, а не чернота через 15 блоков
import test from 'node:test';
import assert from 'node:assert/strict';
import { guess, profile, SOFT } from '../src/render/litCols.ts';

const K = Uint8Array.from([0, 1, 2, 2 | SOFT]), AIR = 0, STONE = 1, WATER = 2, LEAF = 3;
/** один столбец снизу вверх: [блок, свет неба] */
const column = (cells: [number, number][], lit = true) => { const out = new Uint8Array(4); profile(cells.length - 1, 0, y => [cells[y][0]], y => [cells[y][1] << 4], lit, K, out, [0]); return (h: number) => guess(out, 0, h + 1); }; // h + 1 — от дна мира, как в шейдере
const rows = (n: number, b: number, l: number) => Array.from({ length: n }, (): [number, number] => [b, l]);

test('под кроной над обрывом — тень, а не чернота', () => {
  const at = column([...rows(10, STONE, 0), ...rows(60, AIR, 11), ...rows(3, LEAF, 14), ...rows(5, AIR, 15)]);
  assert.equal(at(75), 15); for (const y of [69, 40, 10]) assert.equal(at(y), 11, 'высота ' + y); assert.ok(at(8) < 11); assert.equal(at(-5), 0);
});
test('под землёй и на дне моря — темно, как раньше', () => {
  const land = column([...rows(40, STONE, 0), ...rows(9, AIR, 0), ...rows(20, STONE, 0), ...rows(5, AIR, 15)]); assert.equal(land(69), 15); assert.equal(land(45), 0);
  const sea = column([...rows(20, STONE, 0), ...Array.from({ length: 30 }, (_, i): [number, number] => [WATER, Math.max(0, i - 15)]), ...rows(5, AIR, 15)]); assert.equal(sea(50), 15); assert.equal(sea(45), 11); assert.equal(sea(20), 0);
});
test('света куска ещё нет — не светлеет под землёй', () => { const at = column([...rows(40, STONE, 0), ...rows(9, AIR, 0), ...rows(20, STONE, 0)], false); assert.equal(at(69), 15); assert.equal(at(45), 0); });
test('столбцы разной высоты вместе — то же, что каждый отдельно', () => {
  const all = Array.from({ length: 64 }, (_, n) => Array.from({ length: 40 }, (_, y): [number, number] => { const v = (n * 7 + y * 13) % 29; return y > 38 - n % 12 ? [AIR, 15] : v < 9 ? [STONE, 0] : v < 12 ? [LEAF, 9] : v < 15 ? [WATER, 8] : [AIR, 4 + v % 10]; }));
  const out = new Uint8Array(256), alone = new Uint8Array(8), who = all.map((_, i) => i); // рядом — столбец, где светло до дна: на нём счёт не кончается раньше
  for (let y = 0; y < 40; y++) all[63][y] = y === 39 ? [LEAF, 9] : [AIR, 15]; profile(39, 0, y => all.map(c => c[y][0]), y => all.map(c => c[y][1] << 4), true, K, out, who);
  all.forEach((c, i) => { profile(39, 0, y => [c[y][0], all[63][y][0]], y => [c[y][1] << 4, all[63][y][1] << 4], true, K, alone, [0, 1]); assert.deepEqual([...out.subarray(i * 4, i * 4 + 4)], [...alone.subarray(0, 4)], 'столбец ' + i); });
});
