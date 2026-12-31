// Приход куска: модуль (world/chunk.rs) и прежний код дают один и тот же мир и один и тот же список дел
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, ck } from '../src/core/world/world.ts';
import { inChunk, scanChunk, useChunk } from '../src/core/world/chunkFast.ts';
import { Growth, earthy, sortOf, ticks } from '../src/core/world/grow.ts';

let s = 11; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, int = (n: number) => Math.floor(rnd() * n);
const PAL = ['', 'minecraft:stone', 'minecraft:dirt', 'minecraft:grass_block[snowy=false]', 'minecraft:lava[level=0]', 'minecraft:short_grass', 'minecraft:water[level=0]', 'minecraft:wheat[age=3]', 'minecraft:mycelium[snowy=false]', 'minecraft:crimson_nylium', 'minecraft:hopper[enabled=true,facing=down]', 'minecraft:oak_leaves[distance=7,persistent=false,waterlogged=false]'];
const chunk = (cx: number, cz: number) => { const ls: [number, number[]][] = []; for (let y = -64; y < 40; y++) { if (y > 10 && rnd() < .2) continue; const r: number[] = []; for (let i = 0; i < 4096;) { const k = Math.min(4096 - i, rnd() < .1 ? 1 + int(900) : 1 + int(9)); r.push(k, y > 30 ? (rnd() < .8 ? 0 : int(PAL.length)) : rnd() < .8 ? 1 : int(PAL.length)); i += k; } ls.push([y, r]); } return [cx, cz, ls] as any; };
const make = () => { const w = new World().keep(48); w.min = -64; w.max = 319; w.endless = true; w.countTicking(id => id % 3 === 1); return w; };
const cols = (w: World) => JSON.stringify([...w.rtCols!].map(([k, v]) => [k, [...v]]).sort((a, b) => (a[0] as number) - (b[0] as number)));

test('распаковка: блоки, счётчики, размер', () => {
  const a = make(), b = make(); for (let n = 0; n < 6; n++) { const c = chunk(n % 3 - 1, n >> 1); useChunk(true); a.putChunk(PAL, c); useChunk(false); b.putChunk(PAL, c); useChunk(true); }
  assert.ok(a.store!.memory && a.size > 1e6); assert.equal(a.size, b.size); assert.deepEqual(a.cnt, b.cnt); assert.equal(cols(a), cols(b)); assert.deepEqual(a.dump(), b.dump()); // шестой кусок лёг поверх прежнего
});
test('перебор клеток: лава, растения, тикающие', () => {
  const w = make(); w.putChunk(PAL, chunk(-1, 2)); w.set('-30,60,150', 'minecraft:lava[level=0]'); /* слой не по порядку */ const c = [...w.chunks.values()][0], hop = (t: string) => /hopper/.test(t);
  const kinds = Uint8Array.from(w.pal, t => !t ? 0 : (/lava\[/.test(t) ? 1 : 0) | (ticks(t) || earthy(t) ? 2 : 0) | (hop(t) ? 4 : 0) | (/stone/.test(t) ? 8 : 0)), lava: number[] = [], grow: number[] = [], self: number[] = [];
  for (const [y, l] of c.layers) for (let i = 0; i < 4096; i++) { const f = kinds[l[i]], q = [c.x * 64 + (i & 63), y, c.z * 64 + (i >> 6)]; if (f & 1) lava.push(...q); if (f & 2) grow.push(...q); if (f & 4) self.push(...q); }
  const fast = scanChunk(w.store, c, kinds, id => sortOf(w.pal[id] || undefined), w.pal.length)!; assert.ok(fast && fast.grow.length < grow.length); assert.deepEqual(fast.lava, lava); assert.deepEqual(fast.self, self);
  const run = (l: number[], near?: number) => { const g = new Growth((x, y, z) => w.at(x, y, z), () => {}, rnd, () => 319) as any; g.sort = (x: number, y: number, z: number) => sortOf(w.pal[w.idAt(x, y, z)] || undefined); g.seed(l, near); return [[...g.list], g.soil]; };
  const one = run(grow), two = run(fast.grow, fast.near); assert.ok(one[0].length > 100 && one[1].length > 100); assert.deepEqual(two, one);
});
test('уход правленого куска: счёт блоков', () => {
  const a = make(), b = make(), c = chunk(-2, 1), d = chunk(0, 0); for (const w of [a, b]) { w.putChunk(PAL, c); w.putChunk(PAL, d); w.set('-100,5,70', 'minecraft:glass'); w.set('-101,70,71', 'minecraft:glass'); w.set('-102,5,70', ''); }
  useChunk(true); a.dropChunk(ck(-2, 1)); useChunk(false); b.dropChunk(ck(-2, 1)); useChunk(true); assert.equal(a.size, b.size); assert.deepEqual(a.cnt, b.cnt); assert.equal(cols(a), cols(b)); a.dropChunk(ck(0, 0)); assert.equal(a.size, 0); assert.ok(a.cnt.slice(1).every(n => !n));
});
test('в каком куске клетка', () => { for (const x of [-65, -64, -1, 0, 5, 63, 64, 12345, -12345]) for (const z of [-65, -64, -1, 0, 7, 63, 64, 300]) for (const [cx, cz] of [[x >> 6, z >> 6], [(x >> 6) + 1, z >> 6], [x >> 6, (z >> 6) - 1]]) assert.equal(inChunk(`${x},-60,${z}`, cx, cz), cx === x >> 6 && cz === z >> 6); });
