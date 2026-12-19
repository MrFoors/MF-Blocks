// Ломание (Э8): прогресс ломания за тик — как в игре. Игра сама считает BlockState.getDestroyProgress болванчиком на земле с предметом в руке
// (MF-GameDump, ItemsDump → items.json «mineCheck»): 15 предметов × 32 блока. Проверка: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { destroyProgress } from '../src/core/player/mining.ts';

const d = JSON.parse(readFileSync(new URL('../data/game/26.3/items.json', import.meta.url), 'utf8').replace(/(?<=[\s,[:])(-?)Infinity(?=[\s,\]}])/g, '$11e999')) as { mineCheck: [string, string, number][] };
assert.ok(d.mineCheck.length > 400, 'есть проверка из игры');
const bad = d.mineCheck.filter(([it, bl, p]) => destroyProgress(it === 'air' ? '' : it, bl, true) !== Math.fround(p));
assert.deepEqual(bad.map(([it, bl, p]) => `${it} × ${bl}: игра ${p}, у нас ${destroyProgress(it === 'air' ? '' : it, bl, true)}`), []);
// не на земле — в 5 раз медленнее, глаза в воде — ещё в 5
assert.equal(destroyProgress('', 'dirt', false), Math.fround(Math.fround(Math.fround(1 / 5) / .5) / 30));
assert.ok(destroyProgress('', 'dirt', true, true) < destroyProgress('', 'dirt', true));
assert.equal(destroyProgress('diamond_pickaxe', 'bedrock', true), 0, 'коренная порода не ломается');
console.log('ok — прогресс ломания совпал с игрой:', d.mineCheck.length, 'пар');
