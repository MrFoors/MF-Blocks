// Проверка: npm test — биомы в файлах: .schem v3 (у блока), v2 (у столбца), .litematic и .nbt (наше дополнение MFBlocks), мир Minecraft (1.18+).
import assert from 'node:assert/strict';
import { exportAs, type B } from '../src/formats/export.ts';
import { readNBT, parseAny } from '../src/formats/nbt.ts';
import { chunkInto } from '../src/formats/anvil.ts';
import { World } from '../src/core/world/world.ts';

// постройка 8×4×8: левая половина (x < 4) — болото, правая — пустошь
const blocks: B[] = []; for (let x = 0; x < 8; x++) for (let z = 0; z < 8; z++) for (let y = 0; y < 4; y++) blocks.push([x + 100, y + 10, z - 50, 'minecraft:stone']);
const bioAt = (x: number) => x - 100 < 4 ? 'swamp' : 'badlands';
for (const f of ['schem3', 'schem2', 'litematic', 'nbt'] as const) {
  const { bytes } = exportAs(f, blocks, 4000, undefined, undefined, (x) => bioAt(x));
  const out = parseAny(readNBT(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))) as any;
  assert.equal(out.blocks.length, 256, f + ': блоки');
  assert.ok(out.bio?.length, f + ': биомы прочитаны');
  for (const [x, , , b] of out.bio) assert.equal(b, x < 4 ? 'swamp' : 'badlands', f + ': биом в точке x=' + x);
}
// без биомов — как раньше
{ const { bytes } = exportAs('litematic', blocks, 4000); const out = parseAny(readNBT(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))) as any; assert.ok(!out.bio?.length); }

// мир Minecraft: отрезок с палитрой биомов (2 биома — 1 бит на клетку, 64 клетки в одном long)
{
  let v = 0n; for (let i = 0; i < 64; i++) if ((i & 3) >= 2) v |= 1n << BigInt(i); // x-клетка 2,3 → второй биом
  const root = { DataVersion: 3955, xPos: 0, zPos: 0, sections: [{ Y: 0, block_states: { palette: [{ Name: 'minecraft:stone' }] }, biomes: { palette: ['minecraft:desert', 'minecraft:jungle'], data: [BigInt.asIntN(64, v)] } }] };
  const w = new World(); chunkInto(w, root, { x0: 0, z0: 0, x1: 15, z1: 15, y0: 0 });
  assert.equal(w.biomeAt(1, 1, 1), 'desert'); assert.equal(w.biomeAt(13, 5, 9), 'jungle'); assert.equal(w.size, 4096);
}
console.log('biomeio ok');
