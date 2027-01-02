// Книга рецептов: вкладки и группы, что можно сделать, раскладка по сетке (ServerPlaceRecipe, PlaceRecipeHelper)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Inv, type It } from '../src/core/player/inventory.ts';
import { TABS, amounts, biggest, canCraft, collections, pick, place, shows, type BookType, type Recipe } from '../src/core/player/book.ts';
import { craft } from '../src/core/world/crafting.ts';

const it = (id: string, count = 1): It => ({ id: 'minecraft:' + id, count });
const find = (type: BookType, id: string, ing?: string) => collections(type).flat().find(r => r.result.id === 'minecraft:' + id && (!ing || r.ings.some(l => l.includes(ing))))!;
function setup(items: It[], gw = 3, size = gw * gw, creative = false) {
  const inv = new Inv(); items.forEach((x, i) => inv.items[i] = x); const cells: (It | null)[] = Array(size).fill(null), dropped: It[] = [];
  const grid = cells.map((_, i) => ({ get: () => cells[i], set: (v: It | null) => { cells[i] = v; } }));
  const go = (r: Recipe, all = false) => place({ inv, gw, gh: size / gw, grid, clear: grid, extra: grid, creative, drop: x => dropped.push(x) }, r, all);
  return { inv, cells, dropped, go, show: () => cells.map(c => c ? c.id.slice(10) + c.count : '.').join(' '), n: (id: string) => inv.items.reduce((s, c) => s + (c?.id === 'minecraft:' + id ? c.count : 0), 0) };
}

test('все рецепты — на известных вкладках; группа — одна кнопка', () => {
  for (const t of Object.keys(TABS) as BookType[]) { const tabs = TABS[t].map(x => x[0]); for (const c of collections(t)) assert.ok(tabs.includes(c[0].cat), c[0].cat); }
  assert.equal(collections('crafting').filter(c => c[0].group === 'planks').length, 1);
  assert.ok(collections('crafting').find(c => c[0].group === 'planks')!.length > 8);
});
test('каждый рецепт книги раскладывается и крафтит то, что обещал', () => {
  for (const r of collections('crafting').flat()) {
    const need = new Map<string, number>(); for (const l of r.ings) { const id = l.includes('filled_map') ? 'filled_map' : r.w || r.ings.length !== 2 ? l[0] : l.find(x => x !== r.result.id.slice(10)) ?? l[0]; need.set(id, (need.get(id) ?? 0) + 1); } // чёрный мешок чёрной краской не красят
    const s = setup([...need].flatMap(([id, n]) => Array.from({ length: n }, () => it(id))).slice(0, 36)); assert.equal(s.go(r), 'ok', r.result.id);
    const res = craft(s.cells); assert.ok(res, r.result.id + ' ' + s.show()); assert.deepEqual([res.result.id, res.result.count], [r.result.id, r.result.count]);
  }
});
test('тап — по одному, ещё тап — добавить, всё сразу — сколько хватит', () => {
  const s = setup([it('oak_planks', 10)], 2), r = find('crafting', 'crafting_table');
  s.go(r); assert.equal(s.show(), 'oak_planks1 oak_planks1 oak_planks1 oak_planks1'); s.go(r); assert.equal(s.n('oak_planks'), 2);
  s.go(r); assert.equal(s.n('oak_planks'), 2, 'на третий не хватает — ничего не меняется'); s.go(find('crafting', 'stick', 'oak_planks'), true); assert.equal(s.show(), 'oak_planks5 . oak_planks5 .');
});
test('узкая форма — посередине верстака, в сетке 2×2 — с краю', () => {
  const s = setup([it('oak_planks', 2)]); s.go(find('crafting', 'stick', 'oak_planks')); assert.equal(s.show(), '. oak_planks1 . . oak_planks1 . . . .');
  assert.equal(shows(find('crafting', 'iron_pickaxe'), 2, 2), false); assert.equal(shows(find('crafting', 'crafting_table'), 2, 2), true);
});
test('не хватает — сетка освобождается, показываем подсказку', () => {
  const s = setup([it('oak_planks', 4)], 2); s.go(find('crafting', 'crafting_table')); assert.equal(s.go(find('crafting', 'torch')), 'ghost'); assert.equal(s.show(), '. . . .'); assert.equal(s.n('oak_planks'), 4);
});
test('подбор: разные доски, перестановка ингредиентов, вещь с чарами не берём', () => {
  const r = find('crafting', 'crafting_table'); assert.ok(pick(r, new Map([['oak_planks', 1], ['birch_planks', 3]]), 1)); assert.equal(biggest(r, new Map([['oak_planks', 9], ['birch_planks', 7]])), 3);
  const inv = new Inv(); inv.items[0] = { ...it('iron_ingot', 3), components: { 'minecraft:custom_name': 'x' } }; assert.equal(canCraft(find('crafting', 'bucket'), amounts(inv, [])), false);
  // первый ингредиент хватает предмет, нужный второму, — подбор обязан пересадить
  const f = { ings: [['a', 'b'], ['a']] } as unknown as Recipe; assert.deepEqual(pick(f, new Map([['a', 1], ['b', 1]]), 1), ['b', 'a']);
});
test('инвентарь полон, старое из сетки девать некуда: выживание — ничего, творческий — выбросит', () => {
  for (const creative of [false, true]) { const s = setup([it('oak_planks', 64), ...Array.from({ length: 35 }, () => it('stone', 64))], 2, 4, creative); s.cells[0] = it('dirt', 5);
    assert.equal(s.go(find('crafting', 'crafting_table')), creative ? 'ok' : null); assert.equal(s.dropped.length, creative ? 1 : 0); assert.equal(s.cells[0]!.id, creative ? 'minecraft:oak_planks' : 'minecraft:dirt'); }
});
test('печь: сырьё — в верхний слот, готовое — в инвентарь', () => {
  const inv = new Inv(); inv.items[0] = it('raw_iron', 9); const c: (It | null)[] = [null, null, it('glass', 3)], cell = (i: number) => ({ get: () => c[i], set: (v: It | null) => { c[i] = v; } });
  const p = { inv, gw: 1, gh: 1, grid: [cell(0)], clear: [cell(0), cell(2)], extra: [0, 1, 2].map(cell), creative: false, drop: () => { } };
  assert.equal(place(p, find('furnace', 'iron_ingot', 'raw_iron'), true), 'ok'); assert.equal(c[0]!.count, 9); assert.equal(c[2], null); assert.ok(inv.items.some(x => x?.id === 'minecraft:glass'));
});
