// Горшки (код игры 26.3: FlowerPotBlock, DecoratedPotBlock) и содержимое расписного горшка в экспорте. Проверка: npm test
import assert from 'node:assert';
import * as mc from '../src/core/assets/mc.ts';
import { flowerPotUse, potInsert, pottedOf } from '../src/core/world/pots.ts';
import { exportAs } from '../src/formats/export.ts';
import { readNBT } from '../src/formats/nbt.ts';

for (const n of ['flower_pot', 'potted_poppy', 'potted_oak_sapling', 'potted_azalea_bush', 'potted_bamboo', 'poppy', 'oak_sapling', 'azalea', 'bamboo', 'stone'])
  (mc.BLOCKS as any)[n] = { props: {}, def: {} };
// цветочный: растение в пустой — посадить; азалия — свой горшок; не растение — ничего; вынуть — чем угодно, кроме растения
assert.strictEqual(pottedOf('poppy'), 'minecraft:potted_poppy');
assert.strictEqual(pottedOf('azalea'), 'minecraft:potted_azalea_bush');
assert.strictEqual(pottedOf('stone'), null);
assert.strictEqual(flowerPotUse('minecraft:flower_pot', 'oak_sapling'), 'minecraft:potted_oak_sapling');
assert.strictEqual(flowerPotUse('minecraft:flower_pot', 'stone'), null, 'не растение в пустой — ничего');
assert.strictEqual(flowerPotUse('minecraft:potted_poppy', 'oak_sapling'), null, 'растение в занятый — ничего');
assert.strictEqual(flowerPotUse('minecraft:potted_poppy', 'stone'), 'minecraft:flower_pot', 'вынуть');
assert.strictEqual(flowerPotUse('minecraft:potted_poppy', ''), 'minecraft:flower_pot', 'пустой рукой — вынуть');
assert.strictEqual(flowerPotUse('minecraft:stone', 'poppy'), undefined, 'не горшок');
// расписной: пустой — любой, дальше такой же до полной стопки; другой — не лезет
assert.deepStrictEqual(potInsert(null, 'dirt', 64), { item: 'dirt', count: 1 });
assert.deepStrictEqual(potInsert({ item: 'dirt', count: 5 }, 'dirt', 64), { item: 'dirt', count: 6 });
assert.strictEqual(potInsert({ item: 'dirt', count: 64 }, 'dirt', 64), null, 'стопка полна');
assert.strictEqual(potInsert({ item: 'dirt', count: 1 }, 'stone', 64), null, 'другой предмет');
assert.strictEqual(potInsert({ item: 'potion#swiftness', count: 1 }, 'potion#swiftness', 1), null, 'зелье — по одному');
assert.strictEqual(potInsert(null, '', 64), null, 'пустой рукой');
// экспорт: содержимое горшка — блок-сущность в каждом формате
const pot = 'minecraft:decorated_pot[cracked=false,facing=north,waterlogged=false]', d = { item: [10, { id: [8, 'minecraft:dirt'], count: [3, 3] }] };
const blocks: any = [[5, 1, 5, 'minecraft:stone'], [6, 1, 5, pot, d]];
const nbt = (f: any): any => readNBT(exportAs(f, blocks, 4000).bytes.buffer as ArrayBuffer);
const v3 = nbt('schem3').Schematic.Blocks.BlockEntities[0];
assert.deepStrictEqual([v3.Pos, v3.Id, v3.Data.item.id, v3.Data.item.count], [[1, 0, 0], 'minecraft:decorated_pot', 'minecraft:dirt', 3]);
const v2 = nbt('schem2').BlockEntities[0];
assert.deepStrictEqual([[...v2.Pos], v2.Id, v2.item.count], [[1, 0, 0], 'minecraft:decorated_pot', 3]);
const lt = Object.values(nbt('litematic').Regions)[0] as any;
assert.deepStrictEqual([lt.TileEntities[0].x, lt.TileEntities[0].item.id], [1, 'minecraft:dirt']);
const st = nbt('nbt').blocks.find((b: any) => b.nbt);
assert.deepStrictEqual([[...st.pos], st.nbt.id, st.nbt.item.count], [[1, 0, 0], 'minecraft:decorated_pot', 3]);
const fn = new TextDecoder().decode(exportAs('mcfunction', blocks, 4000).bytes);
assert.ok(fn.includes('setblock ~1 ~0 ~0 ' + pot + '{item:{id:"minecraft:dirt",count:3}}'), fn);
console.log('pots ok');
