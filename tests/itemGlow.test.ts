// Динамический свет: предмет светит как свой блок; огонь в воде гаснет
import test from 'node:test';
import assert from 'node:assert/strict';
import { itemGlow, coatGlow } from '../src/core/world/itemGlow.ts';
import { setBlocks } from '../src/core/world/blocks.ts';
import { load } from '../tools/gamedata.ts';

const g0 = load(new URL('..', import.meta.url).pathname), B: Parameters<typeof setBlocks>[0] = {};
for (const b of g0.blocks) B[b.name.slice(10)] = { props: b.props || {}, def: Object.fromEntries((g0.states.props[b.default] || '').split(',').filter(Boolean).map((p: string) => p.split('='))) };
setBlocks(B, Object.keys(B), 5000);

test('сколько светит предмет', () => {
  for (const [n, dry, wet] of [['torch', 14, 0], ['soul_torch', 10, 0], ['redstone_torch', 7, 0], ['lantern', 15, 15], ['sea_lantern', 15, 15], ['glowstone', 15, 15], ['jack_o_lantern', 15, 15], ['lava_bucket', 15, 0], ['campfire', 15, 0], ['sea_pickle', 0, 6],
    ['redstone_lamp', 0, 0], ['candle', 0, 0], ['light#7', 7, 7], ['stone', 0, 0], ['diamond_sword', 0, 0], ['water_bucket', 0, 0]] as [string, number, number][]) { assert.equal(itemGlow(n, false), dry, n); assert.equal(itemGlow(n, true), wet, n + ' в воде'); }
  assert.equal(itemGlow('minecraft:torch', false), 14); assert.equal(itemGlow(null, false), 0);
});
test('моб с ношей', () => {
  assert.equal(coatGlow('minecraft:jack_o_lantern[facing=north]', false), 15); assert.equal(coatGlow('{"id":"minecraft:torch","count":1}', false), 14); assert.equal(coatGlow('{"id":"minecraft:torch","count":1}', true), 0);
  for (const c of ['temperate:red', 'white', 'bow', '']) assert.equal(coatGlow(c, false), 0, c);
});
