// Биом клетки в созданном мире — с размытой границей, как у игры: тот же, по которому создавалась земля (Chunk.biome сверен с записью), и на стыке кусков
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world/world.ts';
import { Lands } from '../src/core/worldgen/endless.ts';
import { gameFile } from './worldgenData.ts';

test('биом блока — как при создании земли, и у края куска; быстрый путь ничего не меняет', async t => {
  const seed = 20261225n; let l: Lands; try { l = await Lands.load(seed, gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const w = new World(); w.min = -64; const C = new Map<string, any>(), n = 96, X = -32, Z = 0; // 2×2 куска вокруг стыка и по чанку с краёв, чтобы были все соседи
  for (let a = -1; a < 3; a++) for (let b = -1; b < 3; b++) { const ids = new Uint8Array(n * 256); let names: string[] = []; for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) { const cx = X + a * 4 + p, cz = Z + b * 4 + q, c = (l as any).climate.chunk((l as any).t.density, cx, cz, -16, n), key = cx + ',' + cz; (l as any).t.density.reset(); names = (l as any).climate.biomes; C.set(key, c); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let h = 0; h < n; h++) ids[h << 8 | q * 4 + j << 4 | p * 4 + i] = c[((j + 1) * 6 + i + 1) * n + h]; }
    w.areas.set((X / 4 + a + 32768) * 65536 + Z / 4 + b + 32768, { ids, names, seed: String(seed) }); }
  const zoom = (l as any).zoom, names = (l as any).climate.biomes; let edge = 0, all = 0;
  for (let x = X * 16; x < X * 16 + 128; x += 3) for (let z = Z * 16; z < Z * 16 + 128; z++) for (const y of [-40, 12, 63, 64, 65, 90]) { const cx = x >> 4, cz = z >> 4, c = C.get(cx + ',' + cz), at = (q: number, h: number, r: number) => names[c[((r - cz * 4 + 1) * 6 + q - cx * 4 + 1) * n + h + 16]];
    const want = zoom.biome(x, y, z, at); assert.equal(w.biomeAt(x, y, z), want, `${x},${y},${z}`); all++; if (want !== at(x >> 2, y >> 2, z >> 2)) edge++; }
  assert.ok(edge > 50, `мест, где граница сдвинулась: ${edge} из ${all}`); console.log(`# граница сдвинулась в ${edge} клетках из ${all}`);
});
