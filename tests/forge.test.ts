// Наковальня: что вышло, цена, можно ли взять, сколько добавки ушло — как в окне самой игры (MF-GameDump, ItemsDump.anvil: anvilCheck)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Anvil, cleanName } from '../src/core/player/anvil.ts';
import { Inv, type It } from '../src/core/player/inventory.ts';
import { customOf } from '../src/core/world/pages.ts';
const all = JSON.parse(readFileSync(new URL('../data/game/26.3/items.json', import.meta.url), 'utf8').replace(/\bInfinity\b/g, '1e999')).anvilCheck as any[];
const EN: Record<string, string> = { 'minecraft:iron_sword': 'Iron Sword', 'minecraft:stick': 'Stick' }, label = (it: It) => customOf(it) || EN[it.id] || '?';
test(`наковальня: ${all.length} раз — как в игре`, () => {
  let made = 0, taken = 0; all.forEach(([a, b, name, free, level, want, cost, may, left, lvl], i) => {
    let paid = 0; const av = new Anvil(new Inv(), () => { }, { free: () => free, level: () => level, label }, n => { paid = n; }); av.input = [a, b]; av.name = cleanName(name ?? ''); const say = `№${i}: ${a?.id} + ${b?.id}, имя ${name}`;
    const r = av.now; assert.deepEqual(r.out, want, say); assert.equal(r.cost, cost, 'цена ' + say); assert.equal(!!r.out && av.may, may, 'взять ' + say); if (want) made++;
    av.menu.click(2); if (may) { taken++; assert.equal(av.input[0], null); } else assert.deepEqual(av.menu.carried, null); assert.deepEqual(av.input[1], left, 'добавка ' + say); assert.equal(level - paid, lvl, 'уровни ' + say);
  }); assert.ok(made > 100 && taken > 60, `${made} ${taken}`);
});
