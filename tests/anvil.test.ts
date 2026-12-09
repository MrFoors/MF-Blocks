// Проверка: npm test — чанки мира Minecraft: 1.18+ (block_states), 1.13–1.15 (сплошной поток бит), до 1.13 (номера блоков), файл региона
import assert from 'node:assert';
import { deflateSync } from 'node:zlib';
import { writeNBT, readNBT } from '../src/formats/nbt.ts';
import { readChunk, chunkInto } from '../src/formats/anvil.ts';
import { World } from '../src/core/world/world.ts';

const pack = (vals: number[], bits: number, span: boolean) => { // как пишет игра
  const per = Math.floor(64 / bits), out: bigint[] = [];
  if (span) { let big = 0n; vals.forEach((v, i) => { big |= BigInt(v) << BigInt(i * bits); }); for (let i = 0; i < Math.ceil(vals.length * bits / 64); i++) out.push(BigInt.asIntN(64, (big >> BigInt(i * 64)) & ((1n << 64n) - 1n))); }
  else for (let i = 0; i < vals.length; i += per) { let l = 0n; for (let j = 0; j < per && i + j < vals.length; j++) l |= BigInt(vals[i + j]) << BigInt(j * bits); out.push(BigInt.asIntN(64, l)); }
  return out;
};
const pal = (names: string[]) => [9, [10, names.map(n => ({ Name: [8, n] }))]];
// отрезок 16³: пол из камня (y=0), столб из 5 разных блоков у (3,·,4), остальное — воздух; палитра 7 → 4 бита
const names = ['minecraft:air', 'minecraft:stone', 'minecraft:dirt', 'minecraft:glass', 'minecraft:oak_planks', 'minecraft:bricks', 'minecraft:sand'];
const vals = Array.from({ length: 4096 }, (_, i) => { const x = i & 15, z = i >> 4 & 15, y = i >> 8; return y === 0 ? 1 : x === 3 && z === 4 && y <= 5 ? y + 1 : 0; });
const want = (w: World, dx: number, dy: number) => { assert.strictEqual(w.size, 256 + 5); assert.strictEqual(w.at(dx + 3, dy + 5, 4), 'minecraft:sand'); assert.strictEqual(w.at(dx + 15, dy, 15), 'minecraft:stone'); };
// 1.18+: чанк (1, 0), отрезок Y = -1 (высоты −16…−1)
const n18 = { DataVersion: [3, 3955], xPos: [3, 1], zPos: [3, 0], sections: [9, [10, [{ Y: [1, -1], block_states: [10, { palette: pal(names), data: [12, pack(vals, 4, false)] }] }, { Y: [1, 0], block_states: [10, { palette: pal(['minecraft:air']) }] }]]] };
{ const w = new World(); chunkInto(w, readNBT(writeNBT('', n18).buffer), { x0: 16, z0: 0, x1: 31, z1: 15, y0: -16 }); want(w, 0, 0); }
// данные блоков (block_entities): сундук с предметами, кафедра с книгой — в координатах участка; вне участка — нет
{ const w = new World(), bes = new Map<string, any>(), n = { ...n18, block_entities: [9, [10, [
    { id: [8, 'minecraft:chest'], x: [3, 19], y: [3, -16], z: [3, 4], Items: [9, [10, [{ Slot: [1, 2], id: [8, 'minecraft:diamond'], count: [3, 5] }]]] },
    { id: [8, 'minecraft:lectern'], x: [3, 20], y: [3, -15], z: [3, 4], Page: [3, 1], Book: [10, { id: [8, 'minecraft:writable_book'], count: [3, 1] }] },
    { id: [8, 'minecraft:chest'], x: [3, 30], y: [3, -16], z: [3, 4], Items: [9, [10, [{ Slot: [1, 0], id: [8, 'minecraft:stone'], count: [3, 1] }]]] }]]] };
  chunkInto(w, readNBT(writeNBT('', n).buffer), { x0: 16, z0: 0, x1: 25, z1: 15, y0: -16 }, bes);
  assert.deepStrictEqual([...bes], [['3,0,4', { Items: [{ Slot: 2, id: 'minecraft:diamond', count: 5 }] }], ['4,1,4', { Page: 1, Book: { id: 'minecraft:writable_book', count: 1 } }]]); }
// граница участка и пол: x1 обрезает, y0 выше пола — пол не попадает
{ const w = new World(); chunkInto(w, readNBT(writeNBT('', n18).buffer), { x0: 16, z0: 0, x1: 20, z1: 15, y0: -15 }); assert.strictEqual(w.size, 5); }
// 1.13–1.15: Level.Sections, числа сплошным потоком (палитра 33 → 6 бит: число переходит через границу long)
const n33: string[] = Array.from({ length: 33 }, (_, i) => i ? 'minecraft:stone' : 'minecraft:air'); n33[32] = 'minecraft:gold_block';
const v33 = vals.map(v => v === 1 ? 32 : v);
const n13 = { DataVersion: [3, 1976], Level: [10, { xPos: [3, 0], zPos: [3, 0], Sections: [9, [10, [{ Y: [1, 0], Palette: pal(n33), BlockStates: [12, pack(v33, 6, true)] }]]] }] };
{ const w = new World(); chunkInto(w, readNBT(writeNBT('', n13).buffer), { x0: 0, z0: 0, x1: 15, z1: 15, y0: 0 }); assert.strictEqual(w.size, 261); assert.strictEqual(w.at(15, 0, 15), 'minecraft:gold_block'); assert.strictEqual(w.at(3, 5, 4), 'minecraft:stone'); }
// до 1.13: номера блоков (35:14 — красная шерсть)
const blocks = new Array(4096).fill(0), data = new Array(2048).fill(0); blocks[0] = 35; data[0] = 14; blocks[1] = 1;
{ const w = new World(); chunkInto(w, readNBT(writeNBT('', { Level: [10, { xPos: [3, 0], zPos: [3, 0], Sections: [9, [10, [{ Y: [1, 0], Blocks: [7, blocks], Data: [7, data] }]]] }] }).buffer), { x0: 0, z0: 0, x1: 15, z1: 15, y0: 0 });
  assert.strictEqual(w.at(0, 0, 0), 'minecraft:red_wool'); assert.strictEqual(w.at(1, 0, 0), 'minecraft:stone'); }
// файл региона: заголовок (смещение в секторах по 4 КиБ) + длина + тип сжатия (2 = zlib)
const nbt = deflateSync(writeNBT('', n18)), region = new Uint8Array(8192 + Math.ceil((nbt.length + 5) / 4096) * 4096);
const i = 4 * (1 + 0 * 32); region[i + 2] = 2; region[i + 3] = 1; new DataView(region.buffer).setUint32(8192, nbt.length + 1); region[8196] = 2; region.set(nbt, 8197);
assert.strictEqual(readChunk(region, 1, 0).xPos, 1); assert.strictEqual(readChunk(region, 0, 0), null);
console.log('anvil ok');
// вся папка мира: берём только World/region, а не Нижний мир (DIM-1) и не entities/ с теми же именами; level.dat — корневой
{ const { openWorld } = await import('../src/formats/anvil.ts');
  const f = (path: string, body: string) => { const x = new File([body], path.split('/').pop()); Object.defineProperty(x, 'webkitRelativePath', { value: path }); return x; };
  const src = await openWorld([f('World/DIM-1/region/r.0.0.mca', 'nether'), f('World/entities/r.0.0.mca', 'mobs'), f('World/region/r.0.0.mca', 'overworld'), f('World/region/r.-1.2.mca', 'b'), f('World/datapacks/p/level.dat', 'no'), f('World/level.dat', 'yes'), f('World/playerdata/x.dat', '')]);
  assert.deepStrictEqual([...src.regions.keys()].sort(), ['-1,2', '0,0']);
  assert.strictEqual(new TextDecoder().decode(await src.regions.get('0,0')()), 'overworld');
  assert.strictEqual(new TextDecoder().decode(await src.level()), 'yes'); }
// 26.1+: обычный мир — в dimensions/minecraft/overworld, Нижний мир — в dimensions/minecraft/the_nether
{ const { openWorld } = await import('../src/formats/anvil.ts');
  const f = (path: string, body: string) => { const x = new File([body], path.split('/').pop()); Object.defineProperty(x, 'webkitRelativePath', { value: path }); return x; };
  const src = await openWorld([f('W/dimensions/minecraft/the_nether/region/r.0.0.mca', 'nether'), f('W/dimensions/minecraft/overworld/region/r.0.0.mca', 'overworld'), f('W/dimensions/minecraft/overworld/entities/r.0.0.mca', 'mobs'), f('W/level.dat', 'yes')]);
  assert.deepStrictEqual([...src.regions.keys()], ['0,0']); assert.strictEqual(new TextDecoder().decode(await src.regions.get('0,0')()), 'overworld'); }
// папка с несколькими мирами (saves в Prism): берём мир с самым верхним level.dat, другие не подмешиваем
{ const { openWorld } = await import('../src/formats/anvil.ts');
  const f = (path: string, body: string) => { const x = new File([body], path.split('/').pop()); Object.defineProperty(x, 'webkitRelativePath', { value: path }); return x; };
  const src = await openWorld([f('saves/B/region/r.5.5.mca', 'b'), f('saves/A/level.dat', 'a'), f('saves/A/region/r.0.0.mca', 'a'), f('saves/B/level.dat', 'b')]);
  assert.deepStrictEqual([...src.regions.keys()], ['0,0']); }
console.log('folder ok');

// в поток File уходит без webkitRelativePath (структурное клонирование) — пути передаются отдельно
{ const { openWorld, pathsOf } = await import('../src/formats/anvil.ts');
  const f = (path: string, body: string) => { const x = new File([body], path.split('/').pop()); Object.defineProperty(x, 'webkitRelativePath', { value: path }); return x; };
  const files = [f('W/DIM-1/region/r.0.0.mca', 'nether'), f('W/region/r.0.0.mca', 'overworld'), f('W/entities/r.0.0.mca', 'mobs'), f('W/level.dat', 'x')];
  const cloned = structuredClone(files);
  assert.equal(cloned[0].webkitRelativePath ?? '', '');
  const src = await openWorld(cloned, pathsOf(files));
  assert.deepEqual([...src.regions.keys()], ['0,0']);
  assert.equal(new TextDecoder().decode(await src.regions.get('0,0')()), 'overworld');
}
