// Украшения Незера: дельты, базальтовые ступени и столбы, пятна породы, светокамень, обломки, огромные грибы. Правила и числа — из файлов игры, порядок бросков — как в ней
import type { GameRandom } from '../random.ts';
import { block, int, name, oneOf, pick, soft, test, type Pick, type Tags, type Test } from './blocks.ts';
import type { Region } from './chunk.ts';
import type { Feature } from './features.ts';

const f = Math.fround, AIR = /^(cave_|void_)?air$/, SIDES = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
/** клетки коробки от ближних к дальним, считая шагами по осям (BlockPos.withinBoxByManhattanDistance); дальше far — не идём */
function* shells(rx: number, ry: number, rz: number, far: number): Generator<[number, number, number]> {
  for (let d = 0; d <= far; d++) { const a = Math.min(rx, d); for (let x = -a; x <= a; x++) { const b = Math.min(ry, d - Math.abs(x)); for (let y = -b; y <= b; y++) { const z = d - Math.abs(x) - Math.abs(y); if (z > rz) continue; yield [x, y, z]; if (z) yield [x, y, -z]; } } }
}

/** DeltaFeature: лужа лавы с каймой из магмы вровень с землёй */
export class Delta implements Feature {
  private o: any; private lava: string; private rim: string; constructor(o: any) { this.o = o; this.lava = block(o.contents); this.rim = block(o.rim); }
  private clear(w: Region, x: number, y: number, z: number) { return !/^(lava|bedrock|nether_bricks|nether_brick_fence|nether_brick_stairs|nether_wart|chest|spawner)$/.test(name(w, x, y, z)) && SIDES.every(([a, b, c]) => AIR.test(name(w, x + a, y + b, z + c)) === (b === 1)); }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    const { o } = this, rimmed = r.double() < .9, a = rimmed ? int(o.rim_size, r) : 0, b = rimmed ? int(o.rim_size, r) : 0, rx = int(o.size, r), rz = int(o.size, r); let any = false;
    for (const [dx, , dz] of shells(rx, 0, rz, Math.max(rx, rz))) { const X = x + dx, Z = z + dz; if (!this.clear(w, X, y, Z)) continue;
      if (a && b) { any = true; w.set(X, y, Z, this.rim); } if (this.clear(w, X + a, y, Z + b)) { any = true; w.set(X + a, y, Z + b, this.lava); } }
    return any;
  }
}
/** SteppedColumnClusterFeature: ступени из базальта */
export class Steps implements Feature {
  private o: any; private what: Pick; private free: Test; private through: Test; private bad: Set<string>;
  constructor(o: any, tags: Tags) { this.o = o; this.what = pick(o.block, tags); this.free = test(o.can_replace, tags); this.through = test(o.continue_through, tags); this.bad = oneOf(o.cannot_place_on, tags); }
  private stands(w: Region, x: number, y: number, z: number) { if (!this.free(w, x, y, z)) return false; const n = name(w, x, y - 1, z); return !AIR.test(n) && !this.bad.has(n); }
  /** с какой высоты начать столбик */
  private foot(w: Region, x: number, y: number, z: number, n: number): number | null {
    if (this.free(w, x, y, z)) { for (; y > w.min + 1 && n > 0; n--, y--) if (this.stands(w, x, y, z)) return y; return null; }
    for (; n > 0; n--, y++) { const b = name(w, x, y, z); if (this.bad.has(b)) return null; if (AIR.test(b)) return y; } return null;
  }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    const { o } = this; if (!this.stands(w, x, y, z)) return false; const high = int(o.height, r), far = Math.min(high, int(o.cluster_reach, r)), side = far * 2 + 1; let any = false;
    for (let n = int(o.column_count, r); n > 0; n--) { const dx = r.int(side) - far; r.int(1); const dz = r.int(side) - far, tall = high - Math.abs(dx) - Math.abs(dz); if (tall < 0) continue; const reach = int(o.column_reach, r);
      for (let c = -reach; c <= reach; c++) for (let a = -reach; a <= reach; a++) { const X = x + dx + a, Z = z + dz + c, away = Math.abs(a) + Math.abs(c); let h = this.foot(w, X, y, Z, away); if (h === null) continue;
        for (let k = tall - (away >> 1); k >= 0; k--, h++) if (this.free(w, X, h, Z)) { w.set(X, h, Z, this.what(w, r, X, h, Z)); any = true; } else if (!this.through(w, X, h, Z)) break; } }
    return any;
  }
}
/** SingleBlockPillarFeature: столб до опоры, на конце — своё украшение */
export class Post implements Feature {
  private o: any; private what: Pick; private free: Test; private cap?: Feature; constructor(o: any, tags: Tags, cap?: Feature) { this.o = o; this.what = pick(o.block, tags); this.free = test(o.can_replace ?? { type: 'true' }, tags); this.cap = cap; }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    const d = this.o.direction === 'up' ? 1 : -1, go = f(this.o.chance_to_continue ?? 1); while (this.free(w, x, y, z) && r.float() < go && y >= w.min && y < w.min + w.height) { w.set(x, y, z, this.what(w, r, x, y, z)); y += d; }
    this.cap?.place(w, r, x, y - d, z); return true;
  }
}
/** ProjectedRandomPatchySquare: неровный квадрат, осевший на землю, — подножие базальтового столба */
export class Skirt implements Feature {
  private o: any; private what: Pick; private free: Test; constructor(o: any, tags: Tags) { this.o = o; this.what = pick(o.block, tags); this.free = test(o.project_through, tags); }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    const n = int(this.o.size, r), all = n * n + 1;
    for (let a = -n; a <= n; a++) for (let c = -n; c <= n; c++) { if (r.int(all) >= all - Math.abs(a * c)) continue; let h = y; for (let k = this.o.max_projection_height; k > 0 && this.free(w, x + a, h - 1, z + c); k--) h--; const s = this.what(w, r, x + a, h, z + c); if (s) w.set(x + a, h, z + c, s); }
    return true;
  }
}
/** ReplaceBlobsFeature: пятно базальта или чернокамня в первой породе снизу от точки */
export class Stain implements Feature {
  private o: any; private from: string; private to: string; constructor(o: any, tags: Tags) { this.o = o; [this.from] = oneOf(o.target, tags); this.to = block(o.state); }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    const low = w.min + 1; y = Math.max(y, low); while (y > low && name(w, x, y, z) !== this.from) y--; if (y <= low) return false;
    const a = int(this.o.radius, r), b = int(this.o.radius, r), c = int(this.o.radius, r); let any = false;
    for (const [dx, dy, dz] of shells(a, b, c, Math.max(a, b, c))) if (name(w, x + dx, y + dy, z + dz) === this.from) { w.set(x + dx, y + dy, z + dz, this.to); any = true; } return any;
  }
}
/** RandomNeighborSpreadFeature: гроздь растёт там, где рядом ровно один свой блок, — светокамень, нарост над лозами */
export class Spread implements Feature {
  private o: any; private what: Pick; private free: Test; private near: Set<string>; constructor(o: any, tags: Tags) { this.o = o; this.what = pick(o.block, tags); this.free = test(o.can_replace, tags); this.near = oneOf(o.accepted_neighbors, tags); }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    const { o } = this; w.set(x, y, z, this.what(w, r, x, y, z));
    for (let n = int(o.attempts, r); n > 0; n--) { const X = x + int(o.xz_offset, r), Y = y + int(o.y_offset, r), Z = z + int(o.xz_offset, r); if (!this.free(w, X, Y, Z)) continue;
      let k = 0; for (const [a, b, c] of SIDES) if (this.near.has(name(w, X + a, Y + b, Z + c)) && ++k > 1) break; if (k === 1) w.set(X, Y, Z, this.what(w, r, X, Y, Z)); }
    return true;
  }
}
/** HugeFungusFeature: огромный багровый или искажённый гриб */
export class Fungus implements Feature {
  private o: any; private stem: string; private hat: string; private glow: string; private base: string; private also: Test; private hatName: string;
  constructor(o: any, tags: Tags) { this.o = o; this.stem = block(o.stem_state); this.hat = block(o.hat_state); this.glow = block(o.decor_state); [this.base] = oneOf(o.valid_base_block.id ?? o.valid_base_block, tags); [this.hatName] = oneOf(o.hat_state.id ?? o.hat_state, tags); this.also = test(o.replaceable_blocks, tags); }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    if (name(w, x, y - 1, z) !== this.base) return false; let high = 4 + r.int(10); if (r.int(12) === 0) high *= 2; if (y + high + 1 >= w.around[4].deep) return false;
    const huge = r.float() < f(.06), n = +huge; w.set(x, y, z, null);
    for (let a = -n; a <= n; a++) for (let c = -n; c <= n; c++) for (let h = y; h < y + high; h++) if ((soft(w.get(x + a, h, z + c)) || this.also(w, x + a, h, z + c)) && (!(a && c) || r.float() < f(.1))) w.set(x + a, h, z + c, this.stem);
    // шляпка
    const red = this.hatName === 'nether_wart_block', size = Math.min(r.int(1 + Math.trunc(high / 3)) + 5, high), from = high - size;
    for (let h = from; h <= high; h++) { let q = h < high - r.int(3) ? 2 : 1; if (size > 8 && h < from + 4) q = 3; q += n;
      for (let a = -q; a <= q; a++) for (let c = -q; c <= q; c++) { const X = x + a, Y = y + h, Z = z + c, ex = Math.abs(a) === q, ez = Math.abs(c) === q, inside = !ex && !ez && h !== high; if (!soft(w.get(X, Y, Z))) continue;
        if (h < from + 3) { if (!inside) this.drop(w, r, X, Y, Z, red); } else if (inside) this.cap(w, r, X, Y, Z, .1, .2, red ? .1 : 0); else if (ex && ez) this.cap(w, r, X, Y, Z, .01, .7, red ? .083 : 0); else this.cap(w, r, X, Y, Z, .0005, .98, red ? .07 : 0); } }
    return true;
  }
  private cap(w: Region, r: GameRandom, x: number, y: number, z: number, glow: number, hat: number, vines: number) { if (r.float() < f(glow)) w.set(x, y, z, this.glow); else if (r.float() < f(hat)) { w.set(x, y, z, this.hat); if (r.float() < f(vines)) this.vines(w, r, x, y - 1, z); } }
  private drop(w: Region, r: GameRandom, x: number, y: number, z: number, red: boolean) { if (name(w, x, y - 1, z) === this.hatName) w.set(x, y, z, this.hat); else if (r.float() < .15) { w.set(x, y, z, this.hat); if (red && r.int(11) === 0) this.vines(w, r, x, y - 1, z); } }
  private vines(w: Region, r: GameRandom, x: number, y: number, z: number) {
    if (w.get(x, y, z)) return; let n = 1 + r.int(5); if (r.int(7) === 0) n *= 2;
    for (let h = 0; h <= n; h++, y--) { if (w.get(x, y, z)) continue; if (h === n || w.get(x, y - 1, z)) { w.set(x, y, z, `minecraft:weeping_vines[age=${23 + r.int(3)}]`); return; } w.set(x, y, z, 'minecraft:weeping_vines_plant'); }
  }
}
