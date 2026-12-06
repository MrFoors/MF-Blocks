// Опора блоков (код игры 26.3: VineBlock, MultifaceBlock, GrowingPlantBlock, BambooStalkBlock, BaseCoral*, MushroomBlock, SnowLayerBlock…). Проверка: npm test
import assert from 'node:assert';
import * as mc from '../src/core/assets/mc.ts';

const FULL = [[-.5, -.5, -.5, .5, .5, .5]];
for (const n of ['stone', 'ice', 'sand', 'mycelium', 'glass']) mc.READY.set('minecraft:' + n, { boxes: FULL });
for (const n of ['vine', 'glow_lichen', 'bamboo', 'snow', 'red_mushroom', 'torch'])
  (mc.BLOCKS as any)[n] = { props: {}, def: {} };
const world = (m: Record<string, string>) => (x: number, y: number, z: number) => (dx: number, dy: number, dz: number) => m[`${x + dx},${y + dy},${z + dz}`];
const at = (m: Record<string, string>, s: string, x = 0, y = 5, z = 0) => mc.settle(s, world(m)(x, y, z), y, 20);
const V = (f: Record<string, boolean>) => mc.str('vine', { east: String(!!f.east), north: String(!!f.north), south: String(!!f.south), up: String(!!f.up), west: String(!!f.west) });

// лиана: держится за целую грань; грань без опоры отпадает; без граней — ломается; боковая — и за лиану сверху
assert.strictEqual(at({ '0,5,-1': 'minecraft:stone' }, V({ north: true })), V({ north: true }));
assert.strictEqual(at({}, V({ north: true })), null, 'без стены — ломается');
assert.strictEqual(at({ '0,5,-1': 'minecraft:stone' }, V({ north: true, east: true })), V({ north: true }), 'грань без опоры отпала');
assert.strictEqual(at({ '0,6,0': V({ north: true }) }, V({ north: true })), V({ north: true }), 'висит под лианой');
assert.strictEqual(at({ '0,6,0': 'minecraft:stone' }, V({ up: true })), V({ up: true }), 'под потолком');
// лишайник: грань без опоры отпадает
const L = (f: string[]) => mc.str('glow_lichen', Object.fromEntries(['down', 'east', 'north', 'south', 'up', 'west'].map(d => [d, String(f.includes(d))]).concat([['waterlogged', 'false']])));
assert.strictEqual(at({ '0,4,0': 'minecraft:stone' }, L(['down', 'up'])), L(['down']));
assert.strictEqual(at({}, L(['down'])), null);
// бамбук: песок, земля, гравий, бамбук — да; камень — нет
assert.ok(mc.survives('minecraft:bamboo', world({ '0,4,0': 'minecraft:sand' })(0, 5, 0), 5));
assert.ok(!mc.survives('minecraft:bamboo', world({ '0,4,0': 'minecraft:stone' })(0, 5, 0), 5));
// кораллы: на целом верху; веер на стене — на целой грани за спиной
assert.ok(mc.survives('minecraft:tube_coral', world({ '0,4,0': 'minecraft:stone' })(0, 5, 0), 5));
assert.ok(!mc.survives('minecraft:tube_coral', world({})(0, 5, 0), 5));
assert.ok(mc.survives('minecraft:dead_brain_coral_wall_fan[facing=north,waterlogged=false]', world({ '0,5,1': 'minecraft:stone' })(0, 5, 0), 5));
assert.ok(!mc.survives('minecraft:dead_brain_coral_wall_fan[facing=north,waterlogged=false]', world({ '0,5,-1': 'minecraft:stone' })(0, 5, 0), 5));
// снег слоем: не на льду; на 8 слоях — да, на 4 — нет
assert.ok(!mc.survives('minecraft:snow[layers=1]', world({ '0,4,0': 'minecraft:ice' })(0, 5, 0), 5));
assert.ok(mc.survives('minecraft:snow[layers=1]', world({ '0,4,0': 'minecraft:stone' })(0, 5, 0), 5));
assert.ok(mc.survives('minecraft:snow[layers=1]', world({ '0,4,0': 'minecraft:snow[layers=8]' })(0, 5, 0), 5));
assert.ok(!mc.survives('minecraft:snow[layers=1]', world({ '0,4,0': 'minecraft:snow[layers=4]' })(0, 5, 0), 5));
// грибы: под открытым небом — нет (свет 15), под крышей — да, у факела — нет, на мицелии — всегда
const mush = (m: Record<string, string>) => mc.survives('minecraft:red_mushroom', world({ '0,4,0': 'minecraft:stone', ...m })(0, 5, 0), 5, 20);
const roof: Record<string, string> = {}; for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) roof[`${x},8,${z}`] = 'minecraft:stone';
assert.ok(!mush({}), 'под небом');
assert.ok(mush(roof), 'под крышей');
assert.ok(!mush({ ...roof, '1,5,0': 'minecraft:torch' }), 'рядом факел (14)');
assert.ok(mush({ ...roof, '3,5,0': 'minecraft:torch' }), 'факел в 3 клетках — свет 11');
assert.ok(!mush({ ...Object.fromEntries(Object.entries(roof).map(([k]) => [k, 'minecraft:glass'])) }), 'стеклянная крыша свет пропускает');
assert.ok(mc.survives('minecraft:red_mushroom', world({ '0,4,0': 'minecraft:mycelium' })(0, 5, 0), 5, 20), 'мицелий');
// свисающие: корни, лианы Незера (на своём стебле), споровый цветок
assert.ok(mc.survives('minecraft:hanging_roots[waterlogged=false]', world({ '0,6,0': 'minecraft:stone' })(0, 5, 0), 5));
assert.ok(mc.survives('minecraft:weeping_vines_plant', world({ '0,6,0': 'minecraft:weeping_vines_plant' })(0, 5, 0), 5));
assert.ok(!mc.survives('minecraft:weeping_vines[age=0]', world({ '0,4,0': 'minecraft:stone' })(0, 5, 0), 5), 'плакучие растут вниз — снизу не держатся');
assert.ok(mc.survives('minecraft:twisting_vines[age=0]', world({ '0,4,0': 'minecraft:stone' })(0, 5, 0), 5));
assert.ok(!mc.survives('minecraft:kelp[age=0]', world({ '0,4,0': 'minecraft:magma_block' })(0, 5, 0), 5), 'ламинария — не на магме');
assert.ok(mc.needsSupport('minecraft:vine[east=false,north=true,south=false,up=false,west=false]') && mc.needsSupport('minecraft:red_mushroom'));
console.log('support ok');
