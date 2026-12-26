// Точило и ткацкий станок: что вышло — как в окнах самой игры (MF-GameDump, ItemsDump.benches: grindCheck, loomCheck); флаг с узорами — данные туда и обратно
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Grindstone, grind, reward, worth } from '../src/core/player/grindstone.ts';
import { Loom } from '../src/core/player/loom.ts';
import { Inv } from '../src/core/player/inventory.ts';
import { brokenBanner, keyLayers, layersKey, placedBanner, readBanner } from '../src/core/world/banner.ts';
const data = JSON.parse(readFileSync(new URL('../data/game/26.3/items.json', import.meta.url), 'utf8').replace(/\bInfinity\b/g, '1e999'));
test(`точило: ${data.grindCheck.length} пар — как в игре`, () => { let made = 0; data.grindCheck.forEach(([a, b, want, xp]: any[], i: number) => { const r = grind(a, b); if (want) made++; assert.deepEqual(r, want, `№${i}: ${a?.id} + ${b?.id}`); assert.equal(worth(a) + worth(b), xp, 'опыт №' + i); }); assert.ok(made > 60, String(made)); });
test('точило: опыт — от половины до целого; взял — обе вещи ушли', () => {
  assert.equal(reward(0), 0); assert.equal(reward(11, () => 0), 6); assert.equal(reward(11, () => .999), 11); let xp = -1; const inv = new Inv(), g = new Grindstone(inv, () => { }, n => { xp = n; });
  g.input = [{ id: 'minecraft:iron_sword', count: 1, components: { 'minecraft:enchantments': { 'minecraft:sharpness': 5 } } }, null]; g.menu.quick(2); assert.deepEqual(g.input, [null, null]); assert.ok(xp > 0); assert.ok(inv.items.some(i => i?.id === 'minecraft:iron_sword' && !i.components));
});
test(`ткацкий станок: ${data.loomCheck.length} раз — как в игре`, () => { let made = 0; data.loomCheck.forEach(([b, d, p, n, want, sel]: any[], i: number) => { const l = new Loom(new Inv(), () => { }, () => { });
  l.input = [b, d, null]; l.choose(n); if (p) l.input = [b, d, p]; const r = l.result; if (want) made++; assert.deepEqual(r, want, '№' + i); assert.equal(l.pick, sel, 'выбран №' + i); }); assert.ok(made > 25, String(made)); });
test('флаг: узоры с предмета в клетку и обратно, из файла', () => {
  const l = [{ pattern: 'minecraft:rhombus', color: 'cyan' }, { pattern: 'minecraft:stripe_bottom', color: 'light_gray' }], c = { 'minecraft:banner_patterns': l, 'minecraft:custom_name': 'Дом' }; assert.deepEqual(brokenBanner(placedBanner(c)), c); assert.equal(placedBanner({}), null);
  assert.deepEqual(keyLayers(layersKey(l)), l); assert.deepEqual(readBanner({ id: 'minecraft:banner', patterns: l }), { patterns: l }); assert.equal(readBanner({ id: 'minecraft:chest', patterns: l }), null);
});
