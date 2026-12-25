// Листва в старых постройках (world/leaves.ts): у бревна — считается, без бревна — вечная, не осыпается
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepList } from '../src/core/world/leaves.ts';

const L = (d: number, p = false) => `minecraft:oak_leaves[distance=${d},persistent=${p},waterlogged=false]`;
test('старая листва: до шести клеток от бревна — с расстоянием, дальше и отдельно — вечная', () => {
  const list: [number, number, number, string][] = [[0, 1, 0, 'minecraft:oak_log[axis=y]'], ...Array.from({ length: 8 }, (_, i) => [i + 1, 1, 0, L(7)] as [number, number, number, string]), [0, 9, 0, L(7)], [1, 9, 0, L(3)], [5, 9, 0, L(7, true)]];
  assert.deepEqual(keepList(list).slice(1).map(c => c[3]), [L(1), L(2), L(3), L(4), L(5), L(6), L(7, true), L(7, true), L(4), L(3), L(7, true)]);
});
