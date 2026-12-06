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
