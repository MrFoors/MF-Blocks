// Туннели и каньоны (docs/worldgen.md, шаг А3): карта вырезанного против записи игры (Actions «Генерация мира»)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { Carvers } from '../src/core/worldgen/carver.ts';
import { CarveRandom } from '../src/core/worldgen/random.ts';
import { GameRandom } from '../src/core/random.ts';
import { gameFile } from './worldgenData.ts';

const D = new URL('../data/game/26.3/worldgen/', import.meta.url), S = new URL('./worldgen/', import.meta.url), read = (u: URL) => JSON.parse(readFileSync(u, 'utf8'));

test('быстрое случайное туннелей — те же числа, что у GameRandom', () => {
  for (const seed of [0n, 1n, -1n, 20261225n, -8817263541234567n]) { const a = new CarveRandom(seed), b = new GameRandom(seed); for (let i = 0; i < 500; i++) { const n = [16, 3, 4, 56, 385][i % 5]; assert.deepEqual([a.int(n), a.float(), a.long(), a.double(), a.bool()], [b.int(n), b.float(), b.long(), b.double(), b.bool()]); } }
});
for (const file of readdirSync(S).filter(f => f.startsWith('carve-')).sort()) test('как в игре: ' + file.replace('.json', ''), async t => {
  const list: string[] = read(new URL(file, S)).biomes.map((b: string) => b.replace('minecraft:', '')), g = read(new URL(file, D)), seed = BigInt(g.seed), at = (x: number, z: number) => list[((x + z) % list.length + list.length) % list.length];
  let carvers: Carvers; try { carvers = await Carvers.load(list, gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  for (const { chunk: [cx, cz], each, count, layers } of g.chunks) {
    for (let i = 0; i < 3; i++) { const m = carvers.mask(seed, cx, cz, at, i), s: string[] = []; m.cells.forEach((v, k) => { if (v) s.push(k + ';'); }); assert.deepEqual([m.count, crc32(s.join(''))], each[i], `${cx},${cz}: вырезатель ${i}`); }
    const m = carvers.mask(seed, cx, cz, at), got: any = {}; for (let y = 0; y < m.height; y++) { let n = 0, s = ''; for (let k = 0; k < 256; k++) if (m.cells[y << 8 | k]) { n++; s += k + ';'; } if (n) got[m.min + y] = [n, crc32(s)]; } assert.equal(m.count, count); assert.deepEqual(got, layers, `${cx},${cz}`);
  }
});
