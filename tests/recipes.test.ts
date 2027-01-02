// Какие рецепты открыты: таблица из данных игры, по одному разу, команда /recipe, старые миры, крафт только по рецептам
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL, Recipes, wayOf } from '../src/core/player/recipes.ts';
import { collections } from '../src/core/player/book.ts';
import { Inv, Menu, tableMenu, type It } from '../src/core/player/inventory.ts';

const it = (id: string, count = 1): It => ({ id: 'minecraft:' + id, count });
test('таблица: все 1739, у каждого рецепта книги есть имя и он открывается', () => {
  assert.equal(ALL.size, 1739); for (const t of ['crafting', 'furnace', 'blast_furnace', 'smoker'] as const) for (const r of collections(t).flat()) assert.equal(ALL.get(r.id)?.out.id, r.result.id, r.id);
  for (const w of ALL.values()) assert.ok(w.out.id.length > 10, w.id);
});
test('нашёл — открылось, второй раз — нет; верстак сразу, лодка — от воды, сундук — от десяти вещей', () => {
  const r = new Recipes(), l: string[] = []; r.opened = w => l.push(...w.map(x => x.id)); r.hit(['*start']); assert.deepEqual(l, ['crafting_table']);
  r.bag([it('oak_log'), null]); assert.ok(l.includes('oak_planks') && l.includes('charcoal')); assert.ok(!r.known.has('chest') && !r.known.has('oak_boat') && !r.known.has('diamond_sword')); const n = l.length; r.bag([it('oak_log')]); assert.equal(l.length, n);
  r.hit(['*water']); assert.ok(r.known.has('oak_boat')); r.bag(Array.from({ length: 10 }, () => it('dirt'))); assert.ok(r.known.has('chest')); assert.deepEqual([...r.fresh].sort(), [...r.known].sort());
});
test('отобрал командой — само не вернётся, а скрафтил — вернётся; запись', () => {
  const r = new Recipes(); r.bag([it('oak_log')]); assert.equal(r.forget(['oak_planks', 'nope']), 1); const q = new Recipes(JSON.parse(JSON.stringify(r.save()))); q.bag([it('oak_log')]); assert.ok(!q.known.has('oak_planks')); assert.equal(q.learn(['oak_planks']), 1);
  const old = new Recipes({ all: 1 }); assert.equal(old.known.size, ALL.size); assert.equal(old.fresh.size, 0); assert.deepEqual(new Recipes(old.save()).known.size, ALL.size);
});
test('по чему сделано: печь, камнерез, кузнечный стол', () => {
  assert.equal(wayOf('furnace', 'potato'), 'baked_potato'); assert.equal(wayOf('stonecutter', 'andesite', 'andesite_slab'), 'andesite_slab_from_andesite_stonecutting'); assert.equal(wayOf('smithing_table', 'netherite_upgrade_smithing_template', 'netherite_axe'), 'netherite_axe_smithing');
  assert.match(wayOf('smithing_table', 'coast_armor_trim_smithing_template', 'iron_helmet')!, /^coast_armor_trim/);
});
test('правило «крафт только по рецептам»: неизвестный не выходит', () => {
  const m = tableMenu(new Inv(), [it('oak_log'), ...Array(8).fill(null)], () => { }); assert.equal(m.slots[0].get()?.id, 'minecraft:oak_planks'); Menu.allowed = () => false; assert.equal(m.slots[0].get(), null); Menu.allowed = () => true;
});
