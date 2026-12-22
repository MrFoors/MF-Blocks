// Подсказка вещи: порядок строк — название, чары, описание, прочность
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemTip, type Tip } from '../src/core/assets/mc.ts';
const text = (l: Tip[]) => l.map(x => x.map(p => p.t).join('')), rec: Tip[] = [[{ t: 'Меч' }], [], [{ t: 'Урон: 7' }]];
test('обычная вещь — как записала игра, пустой хвост убран', () => { assert.deepEqual(text(itemTip(rec, {}, 0, 0)), ['Меч', '', 'Урон: 7']); assert.deepEqual(text(itemTip([[{ t: 'Яблоко' }], []], {}, 0, 0)), ['Яблоко']); });
test('износ и чары', () => assert.deepEqual(text(itemTip(rec, { components: { 'minecraft:damage': 61, 'minecraft:enchantments': { 'minecraft:sharpness': 5, 'minecraft:mending': 1 } } }, 1500, 1561)), ['Меч', 'sharpness 5', 'mending', '', 'Урон: 7', 'Durability: 1500 / 1561']));
