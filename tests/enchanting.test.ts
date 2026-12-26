// Стол зачарования: цены, подсказки, что легло и сколько ушло — как в окне самой игры (MF-GameDump, ItemsDump.table: tableCheck); полки и то, что стоит между, — тоже
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Enchanting } from '../src/core/player/enchanting.ts';
import { Inv } from '../src/core/player/inventory.ts';
import { shelves } from '../src/core/world/shelves.ts';
const all = JSON.parse(readFileSync(new URL('../data/game/26.3/items.json', import.meta.url), 'utf8').replace(/\bInfinity\b/g, '1e999')).tableCheck as any[];
test(`стол зачарования: ${all.length} раз — как в игре`, () => {
  let made = 0; all.forEach(([it, books, between, seed, free, level, lapis, costs, clues, pick, ok, after, left, lvl], i) => {
    const m = new Map<string, string>(books.map((p: number[]) => [String(p), 'minecraft:bookshelf'])); for (const [x, y, z, b] of between) m.set(`${x},${y},${z}`, 'minecraft:' + b);
    let paid = 0; const t = new Enchanting(new Inv(), () => { }, { free: () => free, level: () => level, shelves: () => shelves((x, y, z) => m.get(`${x},${y},${z}`), 0, 0, 0), seed: () => seed }, n => { paid = n; }), say = `№${i}: ${it.id}, полок ${books.length}`;
    t.input = [it, lapis ? { id: 'minecraft:lapis_lazuli', count: lapis } : null]; assert.deepEqual(t.now.map(o => o.cost), costs, 'цены ' + say); assert.deepEqual(t.now.map(o => o.clue), clues, 'подсказки ' + say);
    assert.equal(t.click(pick), ok, 'вышло ' + say); if (ok) made++; assert.deepEqual(t.input[0], after, say); assert.equal(t.lapis, left, 'лазурит ' + say); assert.equal(Math.max(0, level - paid), lvl, 'уровни ' + say);
  }); assert.ok(made > 100, String(made));
});
