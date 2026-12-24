// Структуры (docs/structures.md): наша сборка и постановка против записи игры (Actions «Структуры» → data/game/26.3/structures)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GameRandom } from '../src/core/random.ts';
import { XoroRandom, chunkRandom, legacyAt, startRandom } from '../src/core/structure/random.ts';

const D = new URL('../data/game/26.3/structures/', import.meta.url), rec = (n: string) => JSON.parse(readFileSync(new URL(n + '.json', D), 'utf8'));

test('случайные числа — как в игре', () => {
  const R = rec('_random'), seed = BigInt(R.seed);
  const draws = (r: GameRandom | XoroRandom) => Array.from({ length: 3 }, () => [r.int(10), r.int(16), r.float(), r.double(), r.long(), r.bool(), r.gauss()]).flat();
  const same = (n: string, r: GameRandom | XoroRandom) => draws(r).forEach((v, i) => { const w = R[n][i];
    assert.ok(typeof v === 'bigint' ? v === BigInt(w) : typeof v === 'boolean' ? v === w : i % 7 === 2 ? v === Math.fround(+w) : v === +w, `${n}[${i}]: ${v} — в игре ${w}`); });
  same('legacy', new GameRandom(seed));
  same('legacyAt', legacyAt(new GameRandom(seed).long(), -7, 70, 123));
  same('xoroshiro', new XoroRandom(seed));
  same('xoroshiroAt', new XoroRandom(seed).positional().at(-7, 70, 123));
  same('start', startRandom(seed, -5, 9));
  same('chunk', chunkRandom(seed, -5, 9, 4, 3));
});
