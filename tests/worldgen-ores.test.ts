// Руды и породы (docs/worldgen.md, шаг Б) против записи игры (Actions «Генерация мира» → data/game/26.3/worldgen)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Spot, WorldRandom, decorationSeed } from '../src/core/worldgen/random.ts';
import { XoroRandom, chunkRandom } from '../src/core/structure/random.ts';
import { render } from '../tools/worldgen.ts';
import { compare } from './worldgenData.ts';

test('случайное генерации: быстрое — то же, что сверенное с игрой; порядок украшений — из записи', () => {
  for (const [cx, cz] of [[0, 0], [-5, 9], [1200, -77]]) { const a = new WorldRandom(0n), b = chunkRandom(20261225n, cx, cz, 6, 11); a.seed(BigInt.asIntN(64, decorationSeed(20261225n, cx, cz) + 60011n));
    for (let i = 0; i < 300; i++) { const n = [16, 3, 7, 100, 385, 64][i % 6]; assert.deepEqual([a.int(n), a.float(), a.double(), a.bool(), a.long()], [b.int(n), b.float(), b.double(), b.bool(), b.long()]); } }
  assert.equal(readFileSync(new URL('../src/core/worldgen/gen/order.ts', import.meta.url), 'utf8'), render(), 'gen/order.ts устарел — node tools/worldgen.ts');
});

compare('ores', ['ore']);
test('быстрое случайное клетки (Spot) — те же числа, что у positional().at', () => {
  for (const seed of [0n, 20261225n, -8817263541234567n]) { const p = new XoroRandom(seed).positional(), s = new Spot(p); for (let i = 0; i < 3000; i++) { const x = Math.imul(i, 7919) >> i % 20, y = i % 384 - 64, z = -Math.imul(i, 104729) >> i % 17, a = p.at(x, y, z), b = s.at(x, y, z); assert.deepEqual([b.float(), b.double(), b.int(10), b.int(9)], [a.float(), a.double(), a.int(10), a.int(9)]); } }
});
