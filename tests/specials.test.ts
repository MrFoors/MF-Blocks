// Особые рецепты: сетки, собранные игрой (MF-GameDump: craftCheck), — тот же результат и те же остатки
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { craft } from '../src/core/world/crafting.ts';
import { packItems, unpackItems } from '../src/core/world/containers.ts';
const cases = JSON.parse(readFileSync(new URL('../data/game/26.3/items.json', import.meta.url), 'utf8').replace(/\bInfinity\b/g, '1e999')).craftCheck as any[];
test(`крафт как в игре: ${cases.length} сеток`, () => { let made = 0; cases.forEach(([grid, want, rest], i) => { const r = craft(grid); if (want) made++;
  assert.deepEqual(r?.result ?? null, want, `№${i}: ${grid.filter(Boolean).map((s: any) => s.id).join(', ')}`); if (r) assert.deepEqual(r.rest, rest, `остатки №${i}`); }); assert.ok(made > 150); });
test('шалкер: предметы внутрь и обратно', () => { const items = [{ Slot: 5, id: 'minecraft:stone', count: 64 }, { Slot: 0, id: 'minecraft:shears', count: 1, components: { 'minecraft:damage': 3 } }], c = packItems(items); assert.deepEqual(unpackItems(c), [items[1], items[0]]); assert.equal(packItems([]), null); });
