// Кузнечный стол (core/player/smithing.ts): незерит сохраняет чары и износ, отделка, Shift, крест
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SMITH } from '../src/core/world/gen/items.ts';
import { Inv, type It } from '../src/core/player/inventory.ts';
import { Smithing, smith, trimOf } from '../src/core/player/smithing.ts';

const it = (id: string, count = 1, components?: object): It => ({ id: 'minecraft:' + id, count, ...(components ? { components } : {}) });
const UP = it('netherite_upgrade_smithing_template'), DUNE = it('dune_armor_trim_smithing_template');
test('рецепты: 12 улучшений, 18 узоров, 11 материалов', () => { assert.deepEqual([SMITH.up.length, Object.keys(SMITH.pattern).length, new Set(Object.values(SMITH.material)).size], [12, 18, 11]); });
test('незерит: чары, износ и отделка остаются', () => {
  const c = { 'minecraft:damage': 40, 'minecraft:enchantments': { 'minecraft:protection': 4 }, 'minecraft:trim': { material: 'minecraft:gold', pattern: 'minecraft:dune' } };
  assert.deepEqual(smith(UP, it('diamond_chestplate', 1, c), it('netherite_ingot')), it('netherite_chestplate', 1, c)); assert.equal(smith(UP, it('iron_chestplate'), it('netherite_ingot')), null); assert.equal(smith(UP, it('diamond_sword'), it('gold_ingot')), null);
});
test('отделка: другая — заменяет, такая же — нельзя', () => {
  const a = smith(DUNE, it('iron_helmet', 1, { 'minecraft:damage': 3 }), it('gold_ingot'))!; assert.deepEqual(trimOf(a), { material: 'gold', pattern: 'dune' }); assert.equal((a.components as any)['minecraft:damage'], 3);
  assert.equal(smith(DUNE, a, it('gold_ingot')), null); assert.equal(trimOf(smith(DUNE, a, it('redstone')))?.material, 'redstone'); assert.equal(smith(DUNE, it('diamond_sword'), it('gold_ingot')), null);
});
test('окно: Shift раскладывает по слотам, взял — всего по одному меньше', () => {
  const inv = new Inv(); inv.items[9] = it('netherite_ingot', 3); inv.items[10] = it('diamond_boots'); inv.items[11] = { ...UP, count: 2 }; inv.items[12] = it('dirt'); let made = 0; const s = new Smithing(inv, () => assert.fail('выпало'), () => made++), m = s.menu;
  for (const i of [4, 5, 6]) m.quick(i); assert.deepEqual(s.input.map(i => i?.id), [UP.id, 'minecraft:diamond_boots', 'minecraft:netherite_ingot']); m.quick(7); assert.equal(inv.items[0]?.id, 'minecraft:dirt', 'земля — в хотбар');
  m.click(3); assert.equal(m.carried?.id, 'minecraft:netherite_boots'); assert.deepEqual(s.input.map(i => i?.count ?? 0), [1, 0, 2]); assert.equal(made, 1); assert.equal(s.wrong, false);
  s.input[1] = it('iron_boots'); assert.equal(s.wrong, true); m.click(1); assert.equal(m.carried?.id, 'minecraft:iron_boots', 'поменялось местами'); s.close();
  assert.equal(inv.items.reduce((a, i) => a + (i?.id === 'minecraft:netherite_ingot' ? i.count : 0), 0), 2);
});
