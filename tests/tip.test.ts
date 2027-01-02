// Подсказка вещи: порядок строк — название, чары, описание, прочность
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { itemTip, tipMore, type Tip } from '../src/core/assets/mc.ts';
const text = (l: Tip[]) => l.map(x => x.map(p => p.t).join('')), rec: Tip[] = [[{ t: 'Меч' }], [], [{ t: 'Урон: 7' }]];
test('обычная вещь — как записала игра, пустой хвост убран', () => { assert.deepEqual(text(itemTip(rec, {}, 0, 0)), ['Меч', '', 'Урон: 7']); assert.deepEqual(text(itemTip([[{ t: 'Яблоко' }], []], {}, 0, 0)), ['Яблоко']); });
test('износ и чары; прочность, имя и число компонентов — только с F3+H', () => {
  const tip = () => text(itemTip(rec, { components: { 'minecraft:damage': 61, 'minecraft:enchantments': { 'minecraft:sharpness': 5, 'minecraft:mending': 1 } } }, 1500, 1561, 'diamond_sword')), plain = ['Меч', 'sharpness 5', 'mending', '', 'Урон: 7']; assert.deepEqual(tip(), plain); tipMore.on = true;
  assert.deepEqual(tip(), [...plain, 'Durability: 1500 / 1561', 'minecraft:diamond_sword', '2 component(s)']); tipMore.on = false;
});
test('чародейская книга: чары один раз, хотя они есть и в записи игры; в записи нет чужих значков', () => {
  assert.deepEqual(text(itemTip([[{ t: 'Книга' }], [{ t: 'Громовержец' }]], { components: { 'minecraft:stored_enchantments': { 'minecraft:channeling': 1 } } }, 0, 0)), ['Книга', 'channeling']);
  assert.ok(!/[§\ue000-\uf8ff]/.test(readFileSync(new URL('../public/tips.json', import.meta.url), 'utf8')));
});
