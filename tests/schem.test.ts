// Проверка: npm test — запись/чтение .schem
import assert from 'node:assert';
import { buildSchem, readNBT, parseSchem } from '../src/formats/nbt.ts';

const src: [number, number, number, string][] = [[0, 0, 0, 'minecraft:stone'], [5, 3, -2, 'minecraft:oak_stairs[facing=east]'], [200, 1, 7, 'minecraft:glass']];
const u = buildSchem(src);
const { W, H, L, blocks } = parseSchem(readNBT(u.buffer));
assert.deepStrictEqual([W, H, L], [201, 4, 10]);
const norm = a => a.map(b => b.join()).sort();
assert.deepStrictEqual(norm(blocks), norm(src.map(([x, y, z, s]) => [x, y, z + 2, s])));
console.log('ok');
