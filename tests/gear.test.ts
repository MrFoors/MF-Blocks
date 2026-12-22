// Прочность и броня: числа сверяются с посчитанными самой игрой (items.json: armorCheck, repairCheck)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { absorb, armorOf, bar, damageOf, guard, hurt, mineWear, repair, withDamage } from '../src/core/player/gear.ts';
import { craft } from '../src/core/world/crafting.ts';
import { Life } from '../src/core/player/life.ts';
import type { It } from '../src/core/player/inventory.ts';

const data = JSON.parse(readFileSync(new URL('../data/game/26.3/items.json', import.meta.url), 'utf8').replace(/(?<=[\s,[:])(-?)Infinity(?=[\s,\]}])/g, '$11e999'));
const it = (id: string, d = 0): It => withDamage({ id: 'minecraft:' + id, count: 1 }, d);
const suit = (m: string) => { const l: (It | null)[] = Array(41).fill(null); ['boots', 'leggings', 'chestplate', 'helmet'].forEach((p, i) => l[36 + i] = it(m + '_' + p)); return l; };

test('урон сквозь броню — как у игры', () => { assert.ok(data.armorCheck.length > 100); for (const [d, a, t, r] of data.armorCheck) assert.ok(Math.abs(absorb(d, a, t) - r) < 1e-5 * Math.max(1, r), `${d} ${a} ${t}: ${absorb(d, a, t)} ≠ ${r}`); });
test('починка в крафте — как у игры', () => { assert.ok(data.repairCheck.length > 10); for (const [id, a, b, r] of data.repairCheck) { const g = [it(id, a), null, null, null, it(id, b), null, null, null, null], c = craft(g); assert.equal(damageOf(c!.result as It), r, `${id} ${a}+${b}`); assert.deepEqual(damageOf(repair(it(id, a), it(id, b))!), r); } });
test('кирка служит ровно 250 блоков; трава её не изнашивает; ножницы — изнашивает', () => {
  let p: It | null = it('iron_pickaxe'), n = 0; while (p) { p = hurt(p, mineWear(p, 1.5, 'stone')); n++; } assert.equal(n, 250);
  assert.equal(mineWear(it('iron_pickaxe'), 0, 'short_grass'), 0); assert.equal(mineWear(it('iron_sword'), 1.5, 'stone'), 2); assert.equal(mineWear(it('shears'), 0, 'short_grass'), 1); assert.equal(mineWear(it('stick'), 1.5, 'stone'), 0);
});
test('полоска: у целой нет, цвет от зелёного к красному', () => { assert.equal(bar(it('iron_pickaxe')), null); assert.deepEqual(bar(it('iron_pickaxe', 125)), { w: 7, hue: 60 }); assert.equal(bar(it('iron_pickaxe', 249))!.w, 0); });
test('комплекты: броня и твёрдость', () => { assert.deepEqual(armorOf(suit('iron')), [15, 0]); assert.deepEqual(armorOf(suit('diamond')), [20, 8]); assert.deepEqual(armorOf(suit('netherite')), [20, 12]); });
test('удар: падение — мимо брони и без износа, лава — сквозь броню; незерит от лавы цел', () => {
  const a = suit('iron'); assert.equal(guard(a, 'fall', 9).dmg, 9); assert.equal(damageOf(a[36]!), 0); assert.ok(guard(a, 'lava', 4).dmg < 4); assert.equal(damageOf(a[36]!), 1); guard(a, 'cactus', 13); assert.equal(damageOf(a[36]!), 4);
  const n = suit('netherite'); guard(n, 'lava', 4); assert.equal(damageOf(n[38]!), 0); guard(n, 'cactus', 1); assert.equal(damageOf(n[38]!), 1);
  const b = suit('leather'); b[39] = it('leather_helmet', 54); assert.equal(guard(b, 'cactus', 1).broke, true); assert.equal(b[39], null);
});
test('в здоровье: алмазная броня гасит лаву, падение — нет', () => { const l = new Life(), a = suit('diamond'); l.guard = (s, d) => guard(a, s, d).dmg; l.hurt('lava', 4); assert.ok(l.hp > 18.9 && l.hp < 19.3, String(l.hp)); l.cooldown = 0; const h = l.hp; l.hurt('fall', 5); assert.equal(l.hp, h - 5); });
