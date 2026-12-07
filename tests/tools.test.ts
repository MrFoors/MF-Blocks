// Проверка: npm test — мотыга, лопата, топор как в игре (26.3: BlockTransformers, CampfireBlock).
import assert from 'node:assert/strict';
import { toolUse } from '../src/core/world/blocks.ts';

const u = (item: string, s: string, above?: string, face = 'up') => toolUse(item, 'minecraft:' + s, above && 'minecraft:' + above, face);
assert.equal(u('iron_hoe', 'grass_block[snowy=false]'), 'minecraft:farmland[moisture=0]', 'мотыга: трава — пашня');
assert.equal(u('iron_hoe', 'dirt'), 'minecraft:farmland[moisture=0]');
assert.equal(u('iron_hoe', 'dirt', 'stone'), null, 'сверху блок — нельзя');
assert.equal(u('iron_hoe', 'dirt', undefined, 'down'), null, 'снизу — нельзя');
assert.equal(u('iron_hoe', 'coarse_dirt'), 'minecraft:dirt', 'каменистая земля — в землю');
assert.equal(u('iron_hoe', 'stone'), null);
assert.equal(u('wooden_shovel', 'grass_block[snowy=false]'), 'minecraft:dirt_path', 'лопата: тропинка');
assert.equal(u('wooden_shovel', 'podzol[snowy=false]'), 'minecraft:dirt_path');
assert.equal(u('wooden_shovel', 'dirt', 'oak_planks'), null);
assert.equal(u('wooden_shovel', 'campfire[facing=north,lit=true,signal_fire=false,waterlogged=false]'), 'minecraft:campfire[facing=north,lit=false,signal_fire=false,waterlogged=false]', 'гасит костёр');
assert.equal(u('stone_axe', 'oak_log[axis=y]'), 'minecraft:stripped_oak_log[axis=y]', 'топор: кора');
assert.equal(u('stone_axe', 'crimson_hyphae[axis=x]'), 'minecraft:stripped_crimson_hyphae[axis=x]');
assert.equal(u('stone_axe', 'exposed_copper'), 'minecraft:copper_block', 'окисление');
assert.equal(u('stone_axe', 'oxidized_cut_copper_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]'), 'minecraft:weathered_cut_copper_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]');
assert.equal(u('stone_axe', 'waxed_exposed_copper'), 'minecraft:exposed_copper', 'воск');
assert.equal(u('stone_axe', 'copper_block'), null);
console.log('tools ok');
