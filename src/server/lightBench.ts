// Замер света (docs/light.md): большая постройка из башен с комнатами и правки — для bench/light.bench.ts и окна «Замер скорости»
import { World, SLAB, cellId, ck } from '../core/world/world.ts';
import { Light } from '../core/world/light.ts';

/** город: 25 башен 20×20 по 12 этажей — окна, двери, плиты на полу, факел в каждой комнате; земля 192×192 */
export function city(): World {
  const w = new World(), id = (s: string) => w.id('minecraft:' + s), stone = id('stone'), grass = id('grass_block[snowy=false]'), brick = id('bricks'), glass = id('glass'), plank = id('oak_planks'), torch = id('torch'), slab = id('stone_slab[type=bottom,waterlogged=false]');
  for (let x = -96; x < 96; x++) for (let z = -96; z < 96; z++) { for (let y = 0; y < 4; y++) w.setId(x, y, z, stone); w.setId(x, 4, z, grass); }
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { const X = -90 + a * 38, Z = -90 + b * 38;
    for (let f = 0; f <= 12; f++) { const Y = 5 + f * 5;
      for (let x = 0; x < 20; x++) for (let z = 0; z < 20; z++) { w.setId(X + x, Y, Z + z, plank); if (f === 12) continue;
        const edge = x === 0 || z === 0 || x === 19 || z === 19, wall = x === 10 && z !== 5 || z === 10 && x !== 5;
        if (edge || wall) for (let h = 1; h < 5; h++) w.setId(X + x, Y + h, Z + z, edge && h > 1 && h < 4 && (x + z) % 4 < 2 ? glass : brick); else if ((x + z) % 7 === 0) w.setId(X + x, Y + 1, Z + z, slab); }
      if (f < 12) for (const [x, z] of [[4, 5], [15, 5], [4, 15], [15, 15]]) w.setId(X + x, Y + 1, Z + z, torch); } }
  return w;
}
/** клетки картинки, которые заденет правка: свет клетки виден и на гранях соседей */
export function cells(l: Light) {
  const out = new Map<number, Set<number>>(), add = (k: number, c: number) => { let s = out.get(k); if (!s) out.set(k, s = new Set()); s.add(c); };
  for (const [k, ys] of l.touched) { const c = l.chunks.get(k)!; for (const [y, bits] of ys) for (let q = 0; q < 16; q++) if (bits >> q & 1) for (const b of new Set([Math.floor((y - 1) / SLAB), Math.floor(y / SLAB), Math.floor((y + 1) / SLAB)])) if (b >= 0) add(ck(c.x, c.z), cellId(b, q & 3, q >> 2)); }
  return out;
}
/** факел у поверхности посреди мира — поставить и убрать; мир остаётся прежним (track выключен: проект не помечается изменённым) */
export function lightEdits(w: World, l: Light) {
  const b = w.bounds(false); if (!b) return []; const x = Math.floor((b[0] + b[3]) / 2) + 3, z = Math.floor((b[2] + b[5]) / 2) + 3, y = w.top(x, z) + 1, old = w.track, out: { k: string, ms: number, at: number[], cells: Map<number, Set<number>> }[] = [];
  w.track = false; l.watch = true;
  for (const [k, s] of [['torch', 'minecraft:torch'], ['untorch', '']]) { w.setId(x, y, z, w.id(s)); l.touched.clear(); const t = performance.now(); l.update([[x, y, z]]); const ms = performance.now() - t; out.push({ k, ms, at: [x, y, z], cells: cells(l) }); }
  w.track = old; return out;
}
