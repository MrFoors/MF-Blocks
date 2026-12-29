// Свет за окном точного света — по столбцам (render/litCols.ts): под кроной и навесом столько, сколько есть, а не чернота через 15 блоков
import test from 'node:test';
import assert from 'node:assert/strict';
import { guess, profile, SOFT } from '../src/render/litCols.ts';

const K = Uint8Array.from([0, 1, 2, 2 | SOFT]), AIR = 0, STONE = 1, WATER = 2, LEAF = 3;
/** один столбец снизу вверх: [блок, свет неба] */
const column = (cells: [number, number][], lit = true) => { const out = new Uint8Array(4); profile(cells.length - 1, 0, y => [cells[y][0]], y => [cells[y][1] << 4], lit, K, out, 0, 1); return (h: number) => guess(out, 0, h + 1); }; // h + 1 — от дна мира, как в шейдере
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
