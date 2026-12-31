// Аметистовая жеода (GeodeFeature): несколько точек рядом, у каждой клетки — сумма близостей к ним. Чем больше, тем глубже слой: базальт, кальцит, аметист, пустота.
// Шум чуть мнёт границы, у почти каждой жеоды — трещина наружу. Почки ставятся в конце на отобранных клетках аметиста.
import { GameRandom } from '../random.ts';
import { noise, perlin, type Octave } from '../structure/endTerrain.ts';
import { fluid } from '../structure/site.ts';
import type { Region } from './chunk.ts';
import { int } from './blocks.ts';
import { dotFast } from './rust.ts';
import { full } from './ore.ts';

type Point = [number, number, number, number];
const bare = (s: string) => s.replace(/^#?minecraft:/, '').replace(/\[.*/, ''), DIRS: [string, number, number, number][] = [['down', 0, -1, 0], ['up', 0, 1, 0], ['north', 0, 0, -1], ['south', 0, 0, 1], ['west', -1, 0, 0], ['east', 1, 0, 0]];
/** NormalNoise с одной октавой −4: два шума, второй чуть чаще. Случайное — от хеша имени октавы (String.hashCode «octave_-4») */
function rough(seed: bigint) {
  const r = new GameRandom(seed), name = BigInt([...'octave_-4'].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) | 0, 0)), one = (key: bigint, freq: number): Octave => ({ ...perlin(new GameRandom(name ^ key)), fudge: 1e9, freq, amp: Math.fround(5 / 6) });
  const a = one(r.long(), 1 / 16), b = one(r.long(), 1.0181268882175227 / 16), at = (o: Octave, x: number, y: number, z: number) => Math.fround(o.amp * noise(o, x * o.freq, y * o.freq, z * o.freq)); const both = [a, b].map(o => ({ ...o, smear: false }));
  return (x: number, y: number, z: number) => { const v = dotFast(both, x, y, z); return v === v ? v : Math.fround(at(a, x, y, z) + at(b, x, y, z)); }; // на жеоду 36 тысяч точек: считает модуль на Rust (rust.ts), нет его — прежний код
}

export class Geode {
  private o: any; private keep: Set<string>; private bad: Set<string>; private seed?: bigint; private noise!: ReturnType<typeof rough>;
  private fill: string | null; private inner: string; private bud: string; private middle: string; private outer: string; private crystals: ((facing: string, wet: boolean) => string)[];
  /** o — файл игры worldgen/feature/amethyst_geode.json; чего там нет — по умолчанию из GeodeFeature */
  constructor(o: any, tags: Record<string, Set<string>>) {
    const b = o.blocks, one = (p: any) => { if (p.id === undefined) throw new Error('блок жеоды ' + p.type); return full(p.id); };
    this.o = { distribution_points: { type: 'uniform', min_inclusive: 3, max_inclusive: 4 }, point_offset: { type: 'uniform', min_inclusive: 1, max_inclusive: 2 }, outer_wall_distance: { type: 'uniform', min_inclusive: 4, max_inclusive: 5 }, min_gen_offset: -16, max_gen_offset: 16, noise_multiplier: .05, use_potential_placements_chance: .35, use_alternate_layer0_chance: 0, placements_require_layer0_alternate: true, ...o,
      layers: { filling: 1.7, inner_layer: 2.2, middle_layer: 3.2, outer_layer: 4.2, ...o.layers }, crack: { generate_crack_chance: 1, base_crack_size: 2, crack_point_offset: 2, ...o.crack } };
    this.keep = tags[bare(b.cannot_replace)]; this.bad = tags[bare(b.invalid_blocks)]; this.fill = bare(b.filling_provider.id) === 'air' ? null : one(b.filling_provider); this.inner = one(b.inner_layer_provider); this.bud = one(b.alternate_inner_layer_provider); this.middle = one(b.middle_layer_provider); this.outer = one(b.outer_layer_provider);
    this.crystals = b.inner_placements.map((s: any) => (facing: string, wet: boolean) => full({ Name: 'minecraft:' + bare(typeof s === 'string' ? s : s.Name), Properties: { facing, waterlogged: String(wet) } }));
  }
  private put(w: Region, x: number, y: number, z: number, s: string | null) { const was = w.get(x, y, z); if (!was || !this.keep.has(bare(was))) w.set(x, y, z, s); }
  place(w: Region, rnd: GameRandom, ox: number, oy: number, oz: number): boolean {
    const o = this.o, n = int(o.distribution_points, rnd), wall = o.outer_wall_distance, more = n / (typeof wall === 'number' ? wall : wall.max_inclusive), L = o.layers, C = o.crack, near = (v: number) => 1 / Math.sqrt(v);
    const air = near(L.filling), inner = near(L.inner_layer + more), middle = near(L.middle_layer + more), outer = near(L.outer_layer + more), gap = near(C.base_crack_size + rnd.double() / 2 + (n > 3 ? more : 0)), cracked = rnd.float() < C.generate_crack_chance, points: Point[] = []; let bad = 0;
    for (let i = 0; i < n; i++) { const x = ox + int(wall, rnd), y = oy + int(wall, rnd), z = oz + int(wall, rnd), s = w.get(x, y, z); if ((!s || this.bad.has(bare(s))) && ++bad > o.invalid_blocks_threshold) return false; points.push([x, y, z, int(o.point_offset, rnd)]); }
    const crack: Point[] = []; if (cracked) { const side = rnd.int(4), far = n * 2 + 1, x = side === 0 || side === 2 ? far : 0, z = side === 1 || side === 2 ? far : 0; for (const y of [7, 5, 1]) crack.push([ox + x, oy + y, oz + z, C.crack_point_offset]); }
    if (this.seed !== w.seed) { this.seed = w.seed; this.noise = rough(w.seed); }
    const sum = (l: Point[], x: number, y: number, z: number, add: number) => { let v = 0; for (const p of l) { const dx = x - p[0], dy = y - p[1], dz = z - p[2]; v += near(dx * dx + dy * dy + dz * dz + p[3]) + add; } return v; }, buds: [number, number, number][] = [], a = o.min_gen_offset, b = o.max_gen_offset;
    for (let z = oz + a; z <= oz + b; z++) for (let y = oy + a; y <= oy + b; y++) for (let x = ox + a; x <= ox + b; x++) {
      const add = this.noise(x, y, z) * o.noise_multiplier; let v = 0; /* сумма — на месте: почти все 36 тысяч клеток отсеиваются здесь */ for (let i = 0; i < points.length; i++) { const p = points[i], dx = x - p[0], dy = y - p[1], dz = z - p[2]; v += 1 / Math.sqrt(dx * dx + dy * dy + dz * dz + p[3]) + add; } if (v < outer) continue;
      if (v >= air) this.put(w, x, y, z, this.fill);
      else if (cracked && sum(crack, x, y, z, add) >= gap) { this.put(w, x, y, z, null); for (const [, dx, dy, dz] of DIRS) if (fluid(w.get(x + dx, y + dy, z + dz))) w.chunk(x + dx, z + dz)!.marks.push([x + dx, y + dy, z + dz]); } // жидкость рядом потечёт в трещину
      else if (v >= inner) { const bud = rnd.float() < o.use_alternate_layer0_chance; this.put(w, x, y, z, bud ? this.bud : this.inner); if ((bud || !o.placements_require_layer0_alternate) && rnd.float() < o.use_potential_placements_chance) buds.push([x, y, z]); }
      else this.put(w, x, y, z, v >= middle ? this.middle : this.outer);
    }
    for (const [x, y, z] of buds) { const make = this.crystals[rnd.int(this.crystals.length)]; for (const [d, dx, dy, dz] of DIRS) { const s = w.get(x + dx, y + dy, z + dz), water = fluid(s) === 'water' && /:water\b/.test(s!); if (s && !water && !/:water\[level=([89]|1\d)\]/.test(s)) continue; this.put(w, x + dx, y + dy, z + dz, make(d, water)); break; } }
    return true;
  }
}
