// Проверка: npm test — .litematic (плотная упаковка, отрицательный размер), .nbt структура, старый .schematic
import assert from 'node:assert';
import { writeNBT, readNBT, parseAny, legacyName } from '../src/formats/nbt.ts';

const sorted = (b: any[]) => b.map(x => x.join()).sort();
// Litematica: регион 3×2×2 с отрицательным x-размером, палитра из 5 (3 бита) — числа переходят через границу long
const pal = ['minecraft:air', 'minecraft:stone', 'minecraft:oak_log[axis=x]', 'minecraft:glass', 'minecraft:dirt'];
const vals = [1, 2, 3, 4, 0, 1, 2, 3, 4, 1, 1, 2]; // x быстрее всего, потом z, потом y
let big = 0n; vals.forEach((v, i) => { big |= BigInt(v) << BigInt(i * 3); });
const longs = [BigInt.asIntN(64, big & ((1n << 64n) - 1n))]; // 36 бит — в одном long; второй тест ниже — через границу
const lit = (sx: number, ls: bigint[], vs: number[], ps = pal) => readNBT(writeNBT('', {
  Regions: [10, { main: [10, { Position: [10, { x: [3, 10], y: [3, 0], z: [3, 5] }], Size: [10, { x: [3, sx], y: [3, 2], z: [3, 2] }],
    BlockStatePalette: [9, [10, ps.map(s => { const [n, p] = s.split('['); const props = p ? Object.fromEntries(p.slice(0, -1).split(',').map(kv => { const [k, v] = kv.split('='); return [k, [8, v]]; })) : null; return props ? { Name: [8, n], Properties: [10, props] } : { Name: [8, n] }; })]],
    BlockStates: [12, ls] }] }] }).buffer);
const a = parseAny(lit(-3, longs, vals));
const want: [number, number, number, string][] = []; vals.forEach((v, i) => { if (v) want.push([i % 3, Math.floor(i / 6), Math.floor(i / 3) % 2, pal[v]]); });
assert.deepStrictEqual([a.W, a.H, a.L], [3, 2, 2]); assert.deepStrictEqual(sorted(a.blocks), sorted(want));
// 22 значения по 3 бита = 66 бит: 22-е (номер 21) лежит в двух long сразу
const v2 = Array.from({ length: 22 }, (_, i) => (i % 4) + 1); let b2 = 0n; v2.forEach((v, i) => { b2 |= BigInt(v) << BigInt(i * 3); });
const l2 = [BigInt.asIntN(64, b2 & ((1n << 64n) - 1n)), BigInt.asIntN(64, b2 >> 64n)];
const r2 = readNBT(writeNBT('', { Regions: [10, { r: [10, { Position: [10, { x: [3, 0], y: [3, 0], z: [3, 0] }], Size: [10, { x: [3, 22], y: [3, 1], z: [3, 1] }], BlockStatePalette: [9, [10, pal.map(n => ({ Name: [8, n.split('[')[0]] }))]], BlockStates: [12, l2] }] }] }).buffer);
assert.strictEqual(parseAny(r2).blocks.find(b => b[0] === 21)[3], pal[v2[21]].split('[')[0]);
// структура .nbt: палитра + блоки с координатами, воздух и structure_void пропускаются
const s = parseAny(readNBT(writeNBT('', {
  size: [9, [3, [2, 2, 1]]], palette: [9, [10, [{ Name: [8, 'minecraft:stone'] }, { Name: [8, 'minecraft:oak_stairs'], Properties: [10, { facing: [8, 'east'] }] }, { Name: [8, 'minecraft:structure_void'] }]]],
  blocks: [9, [10, [{ pos: [9, [3, [0, 0, 0]]], state: [3, 0] }, { pos: [9, [3, [1, 1, 0]]], state: [3, 1] }, { pos: [9, [3, [1, 0, 0]]], state: [3, 2] }]]],
}).buffer));
assert.deepStrictEqual(sorted(s.blocks), sorted([[0, 0, 0, 'minecraft:stone'], [1, 1, 0, 'minecraft:oak_stairs[facing=east]']]));
// старый .schematic: номера → имена (шерсть по цвету, доски по дереву)
assert.strictEqual(legacyName(35, 14), 'minecraft:red_wool'); assert.strictEqual(legacyName(5, 2), 'minecraft:birch_planks'); assert.strictEqual(legacyName(0, 0), null); assert.strictEqual(legacyName(98, 1), 'minecraft:mossy_stone_bricks');
assert.strictEqual(legacyName(169, 0), 'minecraft:sea_lantern'); assert.strictEqual(legacyName(218, 0), 'minecraft:observer'); // таблица номеров не съехала
const old = parseAny(readNBT(writeNBT('Schematic', { Width: [2, 2], Height: [2, 1], Length: [2, 1], Materials: [8, 'Alpha'], Blocks: [7, [1, 35]], Data: [7, [0, 4]] }).buffer));
assert.deepStrictEqual(sorted(old.blocks), sorted([[0, 0, 0, 'minecraft:stone'], [1, 0, 0, 'minecraft:yellow_wool']]));
console.log('formats ok');

// экспорт: каждый формат читается обратно в те же блоки
{
  const { exportAs, FORMATS } = await import('../src/formats/export.ts');
  const src: [number, number, number, string][] = [];
  const states = ['minecraft:stone', 'minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]', 'minecraft:glass', 'minecraft:red_wool', 'minecraft:oak_planks'];
  for (let x = 0; x < 7; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 5; z++) if ((x * 7 + y * 3 + z) % 3) src.push([x + 10, y + 2, z - 4, states[(x + y + z) % states.length]]);
  const norm = (b: any[]) => { const mn = [0, 1, 2].map(i => Math.min(...b.map(q => q[i]))); return b.map(q => [q[0] - mn[0], q[1] - mn[1], q[2] - mn[2], q[3]].join()).sort(); };
  for (const f of FORMATS) {
    if (f === 'mcfunction') continue;
    const { bytes } = exportAs(f, src, 3955), back = parseAny(readNBT(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
    const want = f === 'schematic' ? src.map(([x, y, z, s]) => [x, y, z, s.split('[')[0]]) : src; // старый формат — без свойств
    assert.deepStrictEqual(norm(back.blocks), norm(want), 'формат ' + f);
  }
  const fn = new TextDecoder().decode(exportAs('mcfunction', src, 3955).bytes);
  assert.ok(fn.includes('setblock ~0 ~0 ~1 ') && fn.split('\n').filter(l => l.startsWith('setblock')).length === src.length, 'mcfunction');
  // литематика с большой палитрой (через границу long)
  const many: [number, number, number, string][] = Array.from({ length: 300 }, (_, i) => [i % 17, Math.floor(i / 289), Math.floor(i / 17) % 17, 'minecraft:' + ['stone', 'dirt', 'glass', 'sand', 'gravel', 'oak_log[axis=y]', 'birch_planks'][i % 7]]);
  const lb = exportAs('litematic', many, 3955).bytes;
  assert.deepStrictEqual(norm(parseAny(readNBT(lb.buffer.slice(lb.byteOffset, lb.byteOffset + lb.byteLength))).blocks), norm(many), 'litematic: много блоков');
  console.log('# ok: экспорт во все форматы читается обратно');
}

// Э6: предметы в контейнерах — экспорт и импорт во всех форматах (Litematica, Sponge v2/v3, структура .nbt): Items с теми же слотами
{
  const { exportAs } = await import('../src/formats/export.ts');
  const items = (l: [number, string, number][]) => ({ Items: [9, [10, l.map(([s, id, n]) => ({ Slot: [1, s], id: [8, 'minecraft:' + id], count: [3, n] }))]] });
  const blocks: any[] = [[5, 1, 3, 'minecraft:chest[facing=south,type=single,waterlogged=false]', items([[0, 'stone', 64], [26, 'ender_pearl', 3]])],
    [7, 1, 3, 'minecraft:hopper[enabled=true,facing=down]', items([[4, 'diamond_sword', 1]])], [8, 2, 3, 'minecraft:stone'],
    [9, 1, 3, 'minecraft:crafter[crafting=false,orientation=north_up,triggered=false]', { Items: [9, [10, []]], disabled_slots: [11, [1, 2, 8]] }],
    [10, 1, 3, 'minecraft:lectern[facing=north,has_book=true,powered=false]', { Page: [3, 2], Book: [10, { id: [8, 'minecraft:writable_book'], count: [3, 1], components: [10, { 'minecraft:writable_book_content': [10, { pages: [9, [10, [{ raw: [8, 'a'] }, { raw: [8, 'b'] }, { raw: [8, 'c'] }]]] }] }] }] }],
    [11, 1, 3, 'minecraft:jukebox[has_record=true]', { RecordItem: [10, { id: [8, 'minecraft:music_disc_cat'], count: [3, 1] }], ticks_since_song_started: [4, 120n] }],
    [12, 1, 3, 'minecraft:brewing_stand[has_bottle_0=false,has_bottle_1=false,has_bottle_2=false]', { BrewTime: [3, 100], Fuel: [3, 7], total_fuel: [3, 20], total_brew_time: [3, 400], speed_multiplier: [5, 1] }],
    [13, 1, 3, 'minecraft:chiseled_bookshelf[facing=north,slot_0_occupied=true,slot_1_occupied=false,slot_2_occupied=false,slot_3_occupied=false,slot_4_occupied=false,slot_5_occupied=false]', { last_interacted_slot: [3, 0], Items: [9, [10, [{ Slot: [1, 0], id: [8, 'minecraft:book'], count: [3, 1] }]]] }]];
  for (const f of ['schem3', 'schem2', 'litematic', 'nbt'] as const) {
    const b = exportAs(f, blocks, 4790).bytes, out: any = parseAny(readNBT(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
    const at = (x: number, y: number, z: number) => out.bes?.find((e: any) => e[0] === x && e[1] === y && e[2] === z)?.[3];
    assert.deepStrictEqual(at(0, 0, 0), { Items: [{ Slot: 0, id: 'minecraft:stone', count: 64 }, { Slot: 26, id: 'minecraft:ender_pearl', count: 3 }] }, f);
    assert.deepStrictEqual(at(2, 0, 0), { Items: [{ Slot: 4, id: 'minecraft:diamond_sword', count: 1 }] }, f);
    assert.deepStrictEqual(at(4, 0, 0), { disabled_slots: [1, 2, 8] }, f + ': крафтер — отключённые слоты');
    assert.deepStrictEqual(at(5, 0, 0), { Page: 2, Book: { id: 'minecraft:writable_book', count: 1, components: { 'minecraft:writable_book_content': { pages: [{ raw: 'a' }, { raw: 'b' }, { raw: 'c' }] } } } }, f + ': кафедра');
    assert.deepStrictEqual(at(6, 0, 0), { RecordItem: { id: 'minecraft:music_disc_cat', count: 1 }, ticks_since_song_started: 120 }, f + ': проигрыватель');
    assert.deepStrictEqual(at(7, 0, 0), { BrewTime: 100, Fuel: 7, total_fuel: 20, total_brew_time: 400, speed_multiplier: 1 }, f + ': стойка');
    assert.deepStrictEqual(at(8, 0, 0), { Items: [{ Slot: 0, id: 'minecraft:book', count: 1 }], last_interacted_slot: 0 }, f + ': резная полка');
    assert.equal(out.bes.length, 7, f);
  }
  // старый .schematic: Count и id без «minecraft:»; числовой id (до 1.8) — пропускаем
  assert.deepStrictEqual(parseAny({ Width: 1, Height: 1, Length: 1, Blocks: new Uint8Array([54]), Data: new Uint8Array([2]), TileEntities: [{ x: 0, y: 0, z: 0, id: 'Chest', Items: [{ Slot: 3, id: 'cobblestone', Count: 12 }, { Slot: 4, id: 4, Count: 1 }] }] }).bes,
    [[0, 0, 0, { Items: [{ Slot: 3, id: 'minecraft:cobblestone', count: 12 }] }]]);
  console.log('# ok: предметы в контейнерах — экспорт и импорт');
}

// 26.3: палитра — строка, { id, properties } или { "": строка } (список разных типов); структура из мира IsoMattric Redstone Lab
{
  const { gunzipSync } = await import('node:zlib'), { readFileSync } = await import('node:fs');
  const b = gunzipSync(readFileSync(new URL('./scenes/builds/isomattric/bay7-comparators.nbt', import.meta.url))), o: any = parseAny(readNBT(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
  assert.ok(o.blocks.length > 50 && o.blocks.every((q: any) => /^minecraft:[a-z_]+(\[|$)/.test(q[3])), 'структура 26.3: все состояния прочитаны');
  assert.ok(o.blocks.some((q: any) => q[3].startsWith('minecraft:redstone_lamp[lit=')), 'лампа со свойствами');
  const { stateOf } = await import('../src/formats/nbt.ts');
  assert.equal(stateOf('minecraft:stone'), 'minecraft:stone'); assert.equal(stateOf({ '': 'minecraft:air' }), 'minecraft:air');
  assert.equal(stateOf({ id: 'minecraft:lever', properties: { face: 'wall', powered: 'false' } }), 'minecraft:lever[face=wall,powered=false]');
  console.log('# ok: формат 26.3 (палитры строками и id/properties)');
}
