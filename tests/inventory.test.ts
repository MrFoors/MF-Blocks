// Инвентарь игрока и окна со слотами (core/player/inventory.ts) — правила AbstractContainerMenu, InventoryMenu, CraftingMenu. Проверка: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Inv, Menu, ownMenu, tableMenu, boxMenu, type It, type Slot, creativePick, invSlot } from '../src/core/player/inventory.ts';
import { dragCount } from '../src/client/ui/count.ts';

const it = (id: string, count = 1): It => ({ id: 'minecraft:' + id, count }), s = (x: It | null | undefined) => x ? x.id.replace('minecraft:', '') + ':' + x.count : '';
const G = (n: number): (It | null)[] => Array(n).fill(null);
test('подобрал: к таким же, потом в пустой, лишнее — обратно', () => {
  const v = new Inv(); v.items[3] = it('stone', 60); assert.equal(v.add(it('stone', 10)), null); assert.equal(s(v.items[3]), 'stone:64'); assert.equal(s(v.items[0]), 'stone:6');
  for (let i = 0; i < 36; i++) v.items[i] = it('dirt', 64); v.items[7] = it('dirt', 60); assert.equal(s(v.add(it('dirt', 10))), 'dirt:6');
  const w = new Inv(); w.add(it('ender_pearl', 20)); assert.equal(s(w.items[0]) + ' ' + s(w.items[1]), 'ender_pearl:16 ender_pearl:4');
});
test('щелчки: взять, половина, положить один, поменять', () => {
  const v = new Inv(); v.items[0] = it('stone', 7); v.items[1] = it('dirt', 3); const m = ownMenu(v, G(4), () => { });
  m.click(36, true); assert.equal(s(m.carried), 'stone:4'); assert.equal(s(v.items[0]), 'stone:3');
  m.click(9, true); assert.equal(s(v.items[9]), 'stone:1'); m.click(37); assert.equal(s(m.carried) + ' ' + s(v.items[1]), 'dirt:3 stone:3');
});
test('крафт 2×2: бревно → доски → палки и верстак; Shift — сколько хватит', () => {
  const v = new Inv(), g = G(4), m = ownMenu(v, g, () => { }); g[0] = it('oak_log', 3); assert.equal(s(m.slots[0].get()), 'oak_planks:4');
  m.click(0); assert.equal(s(m.carried), 'oak_planks:4'); m.click(0); assert.equal(s(m.carried), 'oak_planks:8'); assert.equal(s(g[0]), 'oak_log:1'); m.click(36);
  m.quick(0); assert.equal(g[0], null); assert.equal(v.items.filter(Boolean).reduce((a, b) => a + b!.count, 0), 12);
  const w = new Inv(), h = G(4).map(() => it('oak_planks', 5)), k = ownMenu(w, h, () => { }); assert.equal(s(k.slots[0].get()), 'crafting_table:1'); k.quick(0); assert.equal(s(w.items[8]), 'crafting_table:5', 'результат — с конца хотбара'); assert.ok(h.every(x => !x));
});
test('верстак 3×3: печь; ведро от молока остаётся; закрыл — сетка вернулась', () => {
  const v = new Inv(), g = G(9), m = tableMenu(v, g, () => { }); for (let i = 0; i < 9; i++) if (i !== 4) g[i] = it('cobblestone', 2); assert.equal(s(m.slots[0].get()), 'furnace:1'); m.click(0);
  assert.equal(s(m.carried), 'furnace:1'); m.close(g); assert.equal(v.items.filter(Boolean).map(s).sort().join(' '), 'cobblestone:8 furnace:1'); assert.ok(g.every(x => !x));
  const c = tableMenu(v, g, () => { }); 'milk_bucket milk_bucket milk_bucket sugar egg sugar wheat wheat wheat'.split(' ').forEach((n, i) => g[i] = it(n)); assert.equal(s(c.slots[0].get()), 'cake:1'); c.click(0); assert.deepEqual(g.map(s).slice(0, 4), ['bucket:1', 'bucket:1', 'bucket:1', '']);
});
test('броня: своя, по одной, Shift надевает; цифра меняет', () => {
  const v = new Inv(); v.items[0] = it('iron_helmet'); v.items[1] = it('shield'); v.items[2] = it('stone', 5); const m = ownMenu(v, G(4), () => { });
  m.click(38); m.click(5); assert.equal(s(m.carried), 'stone:5', 'камень на голову не наденешь'); m.click(38);
  m.quick(36); assert.equal(s(v.items[39]), 'iron_helmet:1'); m.quick(37); assert.equal(s(v.items[40]), 'shield:1');
  m.swap(9, 2); assert.equal(s(v.items[9]) + s(v.items[2]), 'stone:5');
});
test('разложить поровну, собрать двойным щелчком, выбросить', () => {
  const v = new Inv(), out: string[] = [], m = tableMenu(v, G(9), x => out.push(s(x))); m.carried = it('stone', 10); m.drag([10, 11, 12], false); assert.equal(s(m.carried) + ' ' + s(v.items[9]), 'stone:1 stone:3');
  m.all(); assert.equal(s(m.carried), 'stone:10'); m.out(true); m.out(); assert.deepEqual(out, ['stone:1', 'stone:9']);
  v.items[0] = it('dirt', 9); m.toss(37, false); m.toss(37, true); assert.deepEqual(out.slice(2), ['dirt:1', 'dirt:8']);
});
test('сундук: Shift туда и обратно; печь: только в свой слот', () => {
  const v = new Inv(), box = G(27), sl = (b: (It | null)[]) => b.map((_, i): Slot => ({ get: () => b[i], set: x => { b[i] = x; } })); v.items[9] = it('stone', 30); const m = boxMenu(v, sl(box), null, () => { });
  m.quick(27); assert.equal(s(box[0]), 'stone:30'); m.quick(0); assert.equal(s(v.items[8]), 'stone:30');
  const f = G(3), p = boxMenu(v, sl(f), x => x.id.endsWith('coal') ? [[1, 2]] : [], () => { }); v.items[0] = it('coal', 4); p.quick(3 + 27); assert.equal(s(f[1]), 'coal:4'); p.quick(3 + 27 + 8); assert.equal(s(v.items[9]), 'stone:30', 'не подходит печи — в инвентарь');
});
test('вкладка творческого: один, ещё один, другой — убрать; Shift — полная стопка; выбранное количество', () => {
  const s = { id: 'minecraft:stone', count: 1 }, d = { id: 'minecraft:dirt', count: 1 }, e = { id: 'minecraft:ender_pearl', count: 1 };
  assert.equal(creativePick(null, s)!.count, 1); assert.equal(creativePick({ ...s, count: 5 }, s)!.count, 6); assert.equal(creativePick({ ...s, count: 64 }, s)!.count, 64); assert.equal(creativePick({ ...s, count: 5 }, s, true)!.count, 4); assert.equal(creativePick(s, s, true), null);
  assert.equal(creativePick(s, d), null); assert.equal(creativePick({ ...s, count: 3 }, null), null); assert.equal(creativePick(null, e, false, true)!.count, 16);
  const inv = new Inv(); inv.items[0] = { ...s, count: 10 }; const m = new Menu(inv, [invSlot(inv, 0)], () => [], () => { }); m.grab(0, 7); assert.equal(m.carried!.count, 7); assert.equal(inv.items[0]!.count, 3);
});
test('число от пальца: вся стопка за 220 пикселей, не меньше 0 и не больше стопки', () => { assert.equal(dragCount(1, 0, 64), 1); assert.equal(dragCount(0, 220, 64), 64); assert.equal(dragCount(10, 24, 16), 12); assert.equal(dragCount(5, -500, 64), 0); assert.equal(dragCount(5, 500, 64), 64); });
test('колесико в творческом: в каждый слот по полной стопке; один слот — ничего', () => {
  const v = new Inv(), m = new Menu(v, [0, 1, 2, 3].map(i => invSlot(v, i)), () => [], () => { }); m.carried = it('emerald', 1); v.items[1] = it('emerald', 5); v.items[3] = it('dirt', 1);
  m.drag([0], false, true); assert.equal(v.items[0], null); assert.ok(m.canDrag(2, 9, true)); assert.ok(!m.canDrag(3, 0, true)); m.drag([0, 1, 2, 3], false, true); assert.deepEqual(v.items.slice(0, 4).map(s), ['emerald:64', 'emerald:64', 'emerald:64', 'dirt:1']); assert.equal(m.carried, null);
});
