// Таблица «климат → биом» и поиск по ней — как в игре. Самой таблицы игры в репозитории нет, только её сумма (docs/worldgen.md, раздел 10)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { crc32 } from 'node:zlib';
import { climateTable } from '../src/core/worldgen/climateTable.ts';

const game = JSON.parse(fs.readFileSync(new URL('../data/game/26.3/worldgen/_climate.json', import.meta.url), 'utf8')), { biomes, rows } = climateTable();
test('таблица климата: строки, их порядок и биомы', () => {
  let sum = 0; const parts: number[] = []; rows.forEach((r, i) => { sum = crc32(r.slice(0, 13).join() + ',' + biomes[r[13]] + ';', sum); if ((i + 1) % 100 === 0) parts.push(sum); });
  const bad = parts.findIndex((v, i) => v !== game.sums[i]); assert.equal(bad, -1, `расходится в строках ${bad * 100}…${bad * 100 + 99}`);
  assert.equal(rows.length, game.rows); assert.equal(sum, game.sum); assert.deepEqual(biomes, game.biomes);
});
test('биом — ближняя строка таблицы', () => {
  let ties = 0; for (const [x, y, z, at, want] of game.spots) {
    let best = Infinity, got = new Set<number>(); for (const r of rows) { let d = 0; for (let i = 0; i < 6; i++) { const v = Math.max(at[i] - r[i * 2 + 1], r[i * 2] - at[i], 0); d += v * v; } if (d < best) { best = d; got = new Set([r[13]]); } else if (d === best) got.add(r[13]); }
    assert.ok(got.has(want), `${x},${y},${z}: в игре ${biomes[want]}, у нас ${[...got].map(b => biomes[b])}`); if (got.size > 1) ties++;
  }
  console.log(`точек ${game.spots.length}, из них на границе двух биомов ${ties}, игра взяла не первую строку: ${game.ties}`);
});
