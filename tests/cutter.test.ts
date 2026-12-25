// Камнерез (core/player/cutter.ts): список, выбор, результат, Shift
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Cutter } from '../src/core/player/cutter.ts';
import { Inv } from '../src/core/player/inventory.ts';

test('камнерез: выбрал — вышло, взял — камня меньше; другой камень — выбор сброшен', () => {
  const inv = new Inv(); inv.items[9] = { id: 'minecraft:stone', count: 5 }; inv.items[10] = { id: 'minecraft:dirt', count: 3 }; let cuts = 0; const c = new Cutter(inv, () => assert.fail('выпало'), () => cuts++), m = c.menu;
  m.quick(3); assert.equal(c.input[0], null, 'земля не пилится — ушла в хотбар'); assert.equal(inv.items[0]?.id, 'minecraft:dirt');
  m.quick(2); assert.equal(c.input[0]?.count, 5); assert.equal(m.slots[1].get(), null); const slab = c.list.findIndex(([n]) => n === 'stone_slab'); assert.ok(slab >= 0);
  c.choose(slab); assert.deepEqual(m.slots[1].get(), { id: 'minecraft:stone_slab', count: 2 }); m.click(1); assert.equal(m.carried?.count, 2); assert.equal(c.input[0]?.count, 4); assert.equal(c.pick, slab);
  m.carried = null; m.quick(1); assert.equal(c.input[0], null, 'Shift — всё сразу'); assert.equal(inv.items.reduce((a, i) => a + (i?.id === 'minecraft:stone_slab' ? i.count : 0), 0), 8); assert.equal(cuts, 5); assert.equal(c.pick, -1);
});
