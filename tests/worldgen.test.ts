// Генерация мира (docs/worldgen.md)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chunk, HEIGHT, MIN_Y, Palette, Region } from '../src/core/worldgen/chunk.ts';

const STONE = 'minecraft:stone', WATER = 'minecraft:water[level=0]';
/** слоёная земля от дна мира — для проверки украшений без настоящей земли */
export function layered(cx: number, cz: number, pal: Palette, ground: [string, number][]) { const c = new Chunk(cx, cz, pal); let y = c.min; for (const [s, n] of ground) { const v = pal.id(s); c.ids.fill(v, y - c.min << 8, y - c.min + n << 8); y += n; } c.freeze(); return c; }

test('чанк: от дна до верха, номера общие, за краем мира — ничего', () => {
  const pal = new Palette(), a = new Chunk(-1, 2, pal), b = new Chunk(0, 0, pal);
  a.set(-16, MIN_Y, 47, STONE); a.set(-1, MIN_Y + HEIGHT - 1, 32, STONE); b.set(3, -7, 5, STONE); a.set(-5, MIN_Y - 1, 40, STONE); a.set(-5, MIN_Y + HEIGHT, 40, STONE);
  assert.equal(a.ids.filter(v => v).length, 2); assert.equal(a.get(-16, -64, 47), STONE); assert.equal(a.get(-1, 319, 32), STONE); assert.equal(a.idAt(-16, -64, 47), b.idAt(3, -7, 5)); assert.equal(a.get(-5, -65, 40), undefined);
  b.data.set('3,-7,5', { id: 'x' }); b.set(3, -7, 5, 'minecraft:cave_air'); assert.equal(b.get(3, -7, 5), undefined); assert.equal(pal.list[b.idAt(3, -7, 5)], 'minecraft:cave_air'); assert.equal(b.data.size, 0);
});

test('карты высот: вода — не дно, _WG после freeze не меняются, остальные — живые', () => {
  const c = layered(0, 0, new Palette(), [[STONE, 100], [WATER, 5]]), all = () => (['WORLD_SURFACE_WG', 'OCEAN_FLOOR_WG', 'WORLD_SURFACE', 'OCEAN_FLOOR', 'MOTION_BLOCKING', 'MOTION_BLOCKING_NO_LEAVES'] as const).map(k => c.top(k, 4, 9));
  assert.deepEqual(all(), [41, 36, 41, 36, 41, 41]); c.set(4, 60, 9, 'minecraft:oak_leaves[distance=7,persistent=false,waterlogged=false]'); assert.deepEqual(all(), [41, 36, 61, 61, 61, 41]);
  c.set(4, 60, 9, null); c.set(4, 35, 9, null); assert.deepEqual(all(), [41, 36, 41, 35, 41, 41]);
  for (let y = 40; y >= MIN_Y; y--) c.set(4, y, 9, null); assert.deepEqual(all(), [41, 36, -64, -64, -64, -64]);
});

test('окно 3×3: соседей читает и пишет, дальше — нет', () => {
  const pal = new Palette(), all = new Map<string, Chunk>(), r = new Region(1n, -3, 7, (x, z) => { const c = layered(x, z, pal, [[STONE, 10]]); all.set(x + ',' + z, c); return c; });
  assert.equal(all.size, 9); assert.equal(r.set(-64, -60, 96, null), true); assert.equal(all.get('-4,6')!.get(-64, -60, 96), undefined); assert.equal(r.set(-17, -60, 143, null), true); assert.equal(all.get('-2,8')!.get(-17, -60, 143), undefined);
  assert.equal(r.set(-65, -60, 100, null), false); assert.equal(r.get(-15, -60, 100), undefined); assert.equal(r.get(-40, -60, 120), STONE); assert.equal(r.top('WORLD_SURFACE_WG', -40, 120), -54); assert.throws(() => r.top('WORLD_SURFACE', 0, 0));
});
