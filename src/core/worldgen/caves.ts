// Украшения пещер: пятна мха и глины, корни азалии, капельник и серные шипы, светящийся лишайник, озёра — по файлам игры, бросок в бросок.
import type { GameRandom } from '../random.ts';
import { mcos, msin } from '../mth.ts';
import { fluidOf } from '../world/fluid.ts';
import { attaches } from '../world/support.ts';
import { faceFull } from '../world/shapes.ts';
import { CAVE, state } from '../structure/site.ts';
import type { Region } from './chunk.ts';
import type { Feature } from './features.ts';
import { nameOf, holds, int, name, num, oneOf, pick, soft, solid, test, type Pick, type Spot, type Tags, type Test } from './blocks.ts';
import { ALL, Cells, FLAT, OPP, go, shuffled, up, type Dir, type V } from './trees.ts';

const f = Math.fround, DOWN = ALL[0], UP = ALL[1], bare = (s: string) => s.replace('minecraft:', '').replace(/\[.*/, '');
const wet = (w: Region, p: V) => fluidOf(w.get(...p))?.t === 'water', open = (w: Region, p: V) => !w.get(...p) || name(w, ...p) === 'water', hollow = (w: Region, p: V) => open(w, p) || name(w, ...p) === 'lava';
const between = (r: GameRandom, a: number, b: number) => r.int(b - a + 1) + a, WATER = 'minecraft:water[level=0]';

/** Column.scan: потолок и пол вокруг точки; нет края — undefined */
export function column(w: Region, p: V, far: number, edge: (p: V) => boolean, inside = open): { top?: number, floor?: number } | null {
  if (!inside(w, p)) return null; const look = (s: number) => { let q = p; for (let i = 1; i < far && inside(w, q); i++) q = up(q, s); return edge(q) ? q[1] : undefined; }; return { top: look(1), floor: look(-1) };
}

/** VegetationPatchFeature: неровное пятно земли на полу или потолке, на нём — растения. pool — лужа: середина пятна становится водой */
export class Patch implements Feature {
  private o: any; private on: Set<string>; private ground: Pick; private grow: Feature; private pool: boolean;
  constructor(o: any, tags: Tags, grow: Feature, pool: boolean) { this.o = o; this.on = oneOf(o.replaceable, tags); this.ground = pick(o.ground_state, tags); this.grow = grow; this.pool = pool; }
  place(w: Region, r: GameRandom, X: number, Y: number, Z: number) {
    const { o } = this, a = int(o.xz_radius, r) + 1, b = int(o.xz_radius, r) + 1, d = o.surface === 'floor' ? DOWN : UP, away = o.surface === 'floor' ? UP : DOWN, edge = f(o.extra_edge_column_chance), more = f(o.extra_bottom_block_chance), chance = f(o.vegetation_chance); let cells = new Cells();
    for (let x = -a; x <= a; x++) for (let z = -b; z <= b; z++) {
      const i = Math.abs(x) === a, j = Math.abs(z) === b; if (i && j || (i || j) && (!edge || r.float() > edge)) continue;
      let p: V = [X + x, Y, Z + z]; for (let n = 0; !w.get(...p) && n < o.vertical_range; n++) p = go(p, d); for (let n = 0; w.get(...p) && n < o.vertical_range; n++) p = go(p, away);
      const q = go(p, d); if (w.get(...p) || !faceFull(w.get(...q), away[0])) continue; const deep = int(o.depth, r) + (more > 0 && r.float() < more ? 1 : 0); if (this.dig(w, r, q, d, deep)) cells.add(q);
    }
    if (this.pool) { const dry = (p: V) => [FLAT[0], FLAT[1], FLAT[2], FLAT[3], DOWN].every(e => faceFull(w.get(...go(p, e)), OPP[e[0]])), water = new Cells(); for (const p of cells.values()) if (dry(p)) water.add(p); for (const p of water.values()) w.set(...p, WATER); cells = water; }
    for (const p of cells.values()) { if (!(chance > 0 && r.float() < chance)) continue; if (!this.pool) { this.grow.place(w, r, ...go(p, away)); continue; } /* в луже растение стоит на дне, в самой воде */ if (this.grow.place(w, r, ...go(up(p, -1), away))) { const s = w.get(...p); if (s?.includes('waterlogged=false')) w.set(...p, s.replace('waterlogged=false', 'waterlogged=true')); } }
    return cells.size > 0;
  }
  private dig(w: Region, r: GameRandom, p: V, d: Dir, n: number) { for (let i = 0; i < n; i++) { const s = this.ground(w, r, ...p)!, was = name(w, ...p); if (bare(s) === was) continue; if (!this.on.has(was)) return i !== 0; w.set(...p, s); p = go(p, d); } return true; }
}

/** RootSystemFeature: над пещерой находит место для дерева, ставит его, а вниз до потолка — столб корней */
export class Roots implements Feature {
  private o: any; private tree: Feature; private on: Set<string>; private ok: Test; private root: Pick; private hang: Pick;
  constructor(o: any, tags: Tags, tree: Feature) { this.o = o; this.tree = tree; this.on = oneOf(o.root_replaceable, tags); this.ok = test(o.allowed_tree_position, tags); this.root = pick(o.root_state_provider, tags); this.hang = pick(o.hanging_root_state_provider, tags); }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    if (w.get(x, y, z)) return false; const { o } = this, d = (n: number) => r.int(n) - r.int(n); if (!this.plant(w, r, [x, y, z])) return true;
    for (let i = 0; i < o.hanging_root_placement_attempts; i++) { const a = x + d(o.hanging_root_radius), b = y + d(o.hanging_roots_vertical_span), p: V = [a, b, z + d(o.hanging_root_radius)]; if (w.get(...p)) continue; const s = this.hang(w, r, ...p)!; if (holds(w, s, ...p) && faceFull(w.get(...up(p)), 'down')) w.set(...p, s); } return true;
  }
  private room(w: Region, p: V) {
    const { o } = this; for (let i = 1; i <= o.required_vertical_space_for_tree; i++) { const q = up(p, i); if (w.get(...q) && !(i + 1 <= o.allowed_vertical_water_for_tree && wet(w, q))) return false; }
    if (o.level_test_distance > 0) for (const d of FLAT) { const q = go(p, d, o.level_test_distance); if (!w.get(...up(q, -o.max_level_deviation)) || w.get(...up(q, o.max_level_deviation))) return false; } return true;
  }
  private plant(w: Region, r: GameRandom, o: V) {
    const j = this.o, d = () => r.int(j.root_radius) - r.int(j.root_radius);
    for (let n = 0; n < j.root_column_max_height; n++) { const p = up(o, n + 1); if (w.top('WORLD_SURFACE', p[0], p[2]) < p[1]) return false; if (!this.ok(w, ...p) || !this.room(w, p)) continue; const s = w.get(...up(p, -1)); if (fluidOf(s)?.t === 'lava' || !solid(s)) return false; if (!this.tree.place(w, r, ...p)) continue;
      for (let h = 0; h < n; h++) for (let i = 0; i < j.root_placement_attempts; i++) { const x = o[0] + d(), q: V = [x, o[1] + h, o[2] + d()]; if (this.on.has(name(w, ...q))) w.set(...q, this.root(w, r, ...q)); } return true; }
    return false;
  }
}

/** чем растут шипы: камень-основа, сам шип, что превращается в основу */
type Kind = { base: string, stone: string, tip: string, on: Set<string> };
const kind = (o: any, tags: Tags): Kind => { const id = (s: any) => bare(typeof s === 'string' ? s : s.id); return { base: id(o.base_block), stone: state(id(o.base_block)), tip: id(o.pointed_block), on: oneOf(o.replaceable_blocks, tags) }; };
const rooted = (w: Region, k: Kind, p: V) => { const n = name(w, ...p); return n === k.base || k.on.has(n); }, turn = (w: Region, k: Kind, p: V) => k.on.has(name(w, ...p)) && (w.set(...p, k.stone), true);
/** growSpeleothem: от основания к острию */
function grow(w: Region, k: Kind, p: V, d: Dir, n: number, merge: boolean) {
  if (!rooted(w, k, up(p, -d[2]))) return; for (let i = 0; i < n; i++, p = go(p, d)) { const left = n - i, size = left === 1 ? merge ? 'tip_merge' : 'tip' : left === 2 ? 'frustum' : i ? 'middle' : 'base'; w.set(...p, state(k.tip, { thickness: size, vertical_direction: d[0], waterlogged: String(wet(w, p)) })); }
}
/** SpeleothemFeature: один шип и клякса основы под ним */
export class Spike implements Feature {
  private k: Kind; private c: number[]; constructor(o: any, tags: Tags) { this.k = kind(o, tags); this.c = [o.chance_of_taller_generation ?? .2, o.chance_of_directional_spread ?? .7, o.chance_of_spread_radius2 ?? .5, o.chance_of_spread_radius3 ?? .5].map(f); }
  place(w: Region, r: GameRandom, ...p: V) {
    const { k, c } = this, a = rooted(w, k, up(p)), b = rooted(w, k, up(p, -1)); if (!a && !b) return false; const d = a && b ? r.bool() ? DOWN : UP : a ? DOWN : UP, root = up(p, -d[2]); turn(w, k, root);
    for (const e of FLAT) { if (r.float() > c[1]) continue; let q = go(root, e); turn(w, k, q); if (r.float() > c[2]) continue; q = go(q, ALL[r.int(6)]); turn(w, k, q); if (r.float() > c[3]) continue; turn(w, k, go(q, ALL[r.int(6)])); }
    grow(w, k, p, d, r.float() < c[0] && open(w, go(p, d)) ? 2 : 1, false); return true;
  }
}
/** Mth.clampedMap */ const map = (v: number, to: number, a: number, b: number) => { const t = v / to; return t < 0 ? a : t > 1 ? b : a + t * (b - a); };
/** SpeleothemClusterFeature: заросли — в каждом столбике шип сверху, шип снизу, иногда лужица */
export class Cluster implements Feature {
  private o: any; private k: Kind; private stone: Set<string>; constructor(o: any, tags: Tags) { this.o = o; this.k = kind(o, tags); this.stone = tags.base_stone_overworld; }
  place(w: Region, r: GameRandom, X: number, Y: number, Z: number) {
    if (!open(w, [X, Y, Z])) return false; const { o } = this, high = int(o.height, r), pool = num(o.wetness, r), dense = num(o.density, r), a = int(o.radius, r), b = int(o.radius, r), rare = f(o.chance_of_speleothem_at_max_distance_from_center), far = o.max_distance_from_edge_affecting_chance_of_speleothem;
    for (let x = -a; x <= a; x++) for (let z = -b; z <= b; z++) { const n = Math.min(a - Math.abs(x), b - Math.abs(z)), t = f(n / far); this.column(w, r, [X + x, Y, Z + z], Math.abs(x) + Math.abs(z), pool, t < 0 ? rare : t > 1 ? 1 : f(rare + f(t * f(1 - rare))), high, dense); } return true;
  }
  private tall(r: GameRandom, far: number, dense: number, max: number) { if (r.float() > dense) return 0; const { o } = this, mean = f(map(far, o.max_distance_from_center_affecting_height_bias, max / 2, 0)); return Math.trunc(Math.max(0, Math.min(max, f(mean + f(f(r.gauss()) * o.height_deviation))))); }
  private column(w: Region, r: GameRandom, p: V, far: number, pool: number, chance: number, high: number, dense: number) {
    const { o, k } = this, c = column(w, p, o.floor_to_ceiling_search_range, q => !open(w, q)); if (!c || c.top === undefined && c.floor === undefined) return; const { top } = c; let { floor } = c; const at = (y: number): V => [p[0], y, p[2]], lava = (y: number) => name(w, ...at(y)) === 'lava';
    if (r.float() < pool && floor !== undefined && this.puddle(w, at(floor))) { w.set(...at(floor), WATER); floor--; }
    const stone = (y: number, s: number) => { for (let n = int(o.speleothem_block_layer_thickness, r); n > 0 && turn(w, k, at(y)); n--) y += s; };
    let a = 0, b = 0; if (r.double() < chance && top !== undefined && !lava(top)) { stone(top, 1); a = this.tall(r, far, dense, floor !== undefined ? Math.min(high, top - floor) : high); }
    if (r.double() < chance && floor !== undefined && !lava(floor)) { stone(floor, -1); const n = o.max_stalagmite_stalactite_height_diff; b = top !== undefined ? Math.max(0, a + between(r, -n, n)) : this.tall(r, far, dense, high); }
    if (top !== undefined && floor !== undefined && top - a <= floor + b) { const y = between(r, Math.max(top - a, floor + 1), Math.min(floor + b, top - 1) + 1); a = top - y; b = y - 1 - floor; }
    const merge = r.bool() && a > 0 && b > 0 && top !== undefined && floor !== undefined && a + b === top - floor - 1; if (top !== undefined) grow(w, k, at(top - 1), DOWN, a, merge); if (floor !== undefined) grow(w, k, at(floor + 1), UP, b, merge);
  }
  private puddle(w: Region, p: V) { const n = name(w, ...p), side = (q: V) => this.stone.has(name(w, ...q)) || wet(w, q); return n !== 'water' && n !== this.k.base && n !== this.k.tip && !wet(w, up(p)) && FLAT.every(d => side(go(p, d))) && side(up(p, -1)); }
}

/** высота столба на расстоянии от оси (getSpeleothemHeight) */
const slope = (far: number, n: number, scale: number, blunt: number) => { const q = Math.max(far, blunt) / n * .384; return Math.max(scale * (.75 * q ** 1.3333333333333333 - q ** .6666666666666666 - .3333333333333333 * Math.log(q)), 0) / .384 * n; };
/** LargeDripstoneFeature: большие столбы от пола и потолка навстречу, широкие — с наклоном «от ветра» */
export class Pillar implements Feature {
  private o: any; private on: Set<string>; private stone: Set<string>; constructor(o: any, tags: Tags) { this.o = o; this.on = oneOf(o.replaceable_blocks, tags); this.stone = tags.base_stone_overworld; }
  place(w: Region, r: GameRandom, X: number, Y: number, Z: number) {
    const { o } = this, c = column(w, [X, Y, Z], o.floor_to_ceiling_search_range ?? 30, q => { const n = name(w, ...q); return n === 'dripstone_block' || n === 'lava' || this.on.has(n); }); if (!c || c.top === undefined || c.floor === undefined || c.top - c.floor - 1 < 4) return false;
    const cr = o.column_radius, lo = Math.max(cr.min_inclusive, cr.source?.min_inclusive ?? cr.min_inclusive), hi = Math.min(cr.max_inclusive, cr.source?.max_inclusive ?? cr.max_inclusive), n = between(r, lo, Math.max(lo, Math.min(hi, Math.trunc(f((c.top - c.floor - 1) * f(o.max_column_radius_to_cave_height_ratio))))));
    const one = (y: number, s: number, b: any) => ({ p: [X, y, Z] as V, s, n, blunt: num(b, r), scale: num(o.height_scale, r) }), l = [one(c.top - 1, -1, o.stalactite_bluntness), one(c.floor + 1, 1, o.stalagmite_bluntness)]; let wind = (p: V) => p;
    if (l.every(q => q.n >= o.min_radius_for_wind && q.blunt >= f(o.min_bluntness_for_wind))) { const v = num(o.wind_speed, r), a = f(r.float() * f(Math.PI)), x = f(mcos(a) * v), z = f(msin(a) * v), m = 16 - n, far = (k: number) => Math.max(-m, Math.min(m, Math.floor(k))); wind = p => [p[0] + far(x * (Y - p[1])), p[1], p[2] + far(z * (Y - p[1]))]; }
    /** отодвинуть основание в камень; не вышло — вдвое тоньше */ const sink = (q: typeof l[0]) => { for (; q.n > 1; q.n = q.n >> 1) { let p = q.p; for (let i = Math.min(10, Math.trunc(slope(0, q.n, q.scale, q.blunt))); i > 0; i--, p = up(p, -q.s)) { if (name(w, ...p) === 'lava') return false; if (this.embedded(w, wind(p), q.n)) { q.p = p; return true; } } } return false; };
    const ok = l.map(sink); l.forEach((q, i) => { if (ok[i]) this.build(w, r, q, wind); }); return true;
  }
  private embedded(w: Region, p: V, n: number) { if (hollow(w, p)) return false; const step = f(6 / n); for (let a = 0; a < f(Math.PI * 2); a = f(a + step)) if (hollow(w, [p[0] + Math.trunc(f(mcos(a) * n)), p[1], p[2] + Math.trunc(f(msin(a) * n))])) return false; return true; }
  private build(w: Region, r: GameRandom, q: { p: V, s: number, n: number, blunt: number, scale: number }, wind: (p: V) => V) {
    for (let x = -q.n; x <= q.n; x++) for (let z = -q.n; z <= q.n; z++) { const far = f(Math.sqrt(x * x + z * z)); if (far > q.n) continue; let h = Math.trunc(slope(far, q.n, q.scale, q.blunt)); if (h <= 0) continue; if (r.float() < .2) h = Math.trunc(f(h * f(f(r.float() * f(1 - f(.8))) + f(.8))));
      let p: V = [q.p[0] + x, q.p[1], q.p[2] + z], out = false; const max = q.s > 0 ? w.top('WORLD_SURFACE_WG', p[0], p[2]) : Infinity;
      for (let i = 0; i < h && p[1] < max; i++, p = up(p, q.s)) { const t = wind(p); if (hollow(w, t)) { out = true; w.set(...t, 'minecraft:dripstone_block'); } else if (out && this.stone.has(name(w, ...t))) break; } }
  }
}

/** есть ли у клетки жидкость и источник ли это воды */ export const spring = (s: string | undefined) => { const q = fluidOf(s); return !!q && q.t === 'water' && q.a >= 8; };
/** MultifaceBlock.getStateForPlacement: приложить грань d к клетке; null — не держится или уже есть */
function face(w: Spot, block: string, p: V, d: Dir) { const was = w.get(...p), mine = !!was && name(w, ...p) === block; if (mine && was.includes(ON[d[0]]) || !attaches(w.get(...go(p, d)), OPP[d[0]])) return null; let s = was; if (!mine) { const key = block + spring(was); s = CLEAN.get(key); if (!s) CLEAN.set(key, s = state(block, { waterlogged: String(spring(was)) })); } return s!.replace(d[0] + '=false', ON[d[0]]); }
/** пустая прожилка или лишайник, сухие и в воде */ const CLEAN = new Map<string, string>(); /** грань есть */ export const ON: Record<string, string> = Object.fromEntries(ALL.map(d => [d[0], d[0] + '=true'])); const BACK: Record<string, Dir> = Object.fromEntries(ALL.map(d => [d[0], ALL.find(k => k[0] === OPP[d[0]])!]));
/** MultifaceSpreader: из клетки p с гранью from — в сторону to: та же клетка, соседняя стена, за угол. Прожилка скалка растёт и от самого скалка, но не на него; ways — сколько способов пробовать */
export function creep(w: Spot, block: string, s: string | undefined, p: V, from: Dir, to: Dir, ways = 3): boolean {
  if (to[0] === from[0] || to[0] === OPP[from[0]]) return false; const vein = block === 'sculk_vein', own = !!s && s.startsWith(block, 10); if ((own || !vein) && !(s!.includes(ON[from[0]]) && !s!.includes(ON[to[0]]))) return false;
  let q = p, k = to; for (let i = 0; i < ways; i++) {
    if (i === 1) { q = go(p, to); k = from; } else if (i === 2) { q = go(q, from); k = BACK[to[0]]; } const n = w.get(...q);
    if (n) { const id = nameOf(n); if (id !== block && (vein ? !soft(n) || fluidOf(n) && !spring(n) || id === 'fire' || id === 'soul_fire' : n !== WATER)) continue; }
    if (vein) { const on = name(w, ...go(q, k)); if (on === 'sculk' || on === 'sculk_catalyst' || on === 'moving_piston' || i === 2 && faceFull(w.get(...go(p, to)), k[0])) continue; }
    const t = face(w, block, q, k); if (t) { w.set(...q, t); return true; }
  }
  return false;
}
/** MultifaceGrowthFeature: лишайник или прожилка скалка на стене, иногда переползает на соседнюю грань */
export class Lichen implements Feature {
  private block: string; private on: Set<string>; private dirs: Dir[]; private chance: number;
  constructor(o: any, tags: Tags) { this.block = bare(o.block); this.on = oneOf(o.can_be_placed_on, tags); this.chance = f(o.chance_of_spreading ?? .5); this.dirs = [...o.can_place_on_ceiling ? [UP] : [], ...o.can_place_on_floor ? [DOWN] : [], ...o.can_place_on_wall ? FLAT : []]; }
  place(w: Region, r: GameRandom, ...p: V) {
    if (!open(w, p)) return false; const l = shuffled(this.dirs, r); if (this.stick(w, r, p, l)) return true;
    for (const d of l) { const near = shuffled(this.dirs.filter(e => e[0] !== OPP[d[0]]), r), q = go(p, d); if ((open(w, q) || name(w, ...q) === this.block) && this.stick(w, r, q, near)) return true; } return false; // игра смотрит search_range раз, но всё в ту же клетку
  }
  private stick(w: Region, r: GameRandom, p: V, l: Dir[]) {
    for (const d of l) { if (!this.on.has(name(w, ...go(p, d)))) continue; const s = face(w, this.block, p, d); if (!s) return false; w.set(...p, s); if (r.float() < this.chance) shuffled(ALL, r).some(e => creep(w, this.block, s, p, d, e)); return true; }
    return false;
  }
}

/** LakeFeature: озеро из нескольких слитых пузырей 16×8×16; ниже середины — жидкость, выше — пустота, вокруг — камень */
export class Lake implements Feature {
  private fluid: Pick; private rim: Pick; private fits: Test; private dig: Test; private edge: Test;
  constructor(o: any, tags: Tags) { this.fluid = pick(o.fluid, tags); this.rim = pick(o.barrier, tags); this.fits = test(o.can_place_feature, tags); this.dig = test(o.can_replace_with_air_or_fluid, tags); this.edge = test(o.can_replace_with_barrier, tags); }
  place(w: Region, r: GameRandom, X: number, Y: number, Z: number) {
    if (Y <= w.chunk(X, Z)!.min + 4) return false; X -= 8; Y -= 4; Z -= 8; const hole = new Uint8Array(2048), at = (x: number, y: number, z: number) => x >= 0 && x < 16 && y >= 0 && y < 8 && z >= 0 && z < 16 && hole[(x * 16 + z) * 8 + y];
    for (let i = r.int(4) + 4; i > 0; i--) { const a = r.double() * 6 + 3, b = r.double() * 4 + 2, c = r.double() * 6 + 3, u = r.double() * (16 - a - 2) + 1 + a / 2, v = r.double() * (8 - b - 4) + 2 + b / 2, t = r.double() * (16 - c - 2) + 1 + c / 2;
      for (let x = 1; x < 15; x++) for (let z = 1; z < 15; z++) for (let y = 1; y < 7; y++) { const d = (x - u) / (a / 2), e = (y - v) / (b / 2), g = (z - t) / (c / 2); if (d * d + e * e + g * g < 1) hole[(x * 16 + z) * 8 + y] = 1; } }
    const fluid = this.fluid(w, r, X, Y, Z)!, shell: V[] = [], inner: V[] = []; for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 0; y < 8; y++) if (at(x, y, z)) inner.push([x, y, z]); else if (at(x + 1, y, z) || at(x - 1, y, z) || at(x, y, z + 1) || at(x, y, z - 1) || at(x, y + 1, z) || at(x, y - 1, z)) shell.push([x, y, z]);
    for (const [x, y, z] of shell) { const p: V = [X + x, Y + y, Z + z], s = w.get(...p); if (y >= 4 ? /^(water|lava|bubble_column)$/.test(name(w, ...p)) : !solid(s) && s !== fluid) return false; if (!this.fits(w, ...p)) return false; }
    for (const [x, y, z] of inner) { const p: V = [X + x, Y + y, Z + z]; if (this.dig(w, ...p)) w.set(...p, y >= 4 ? CAVE : fluid); }
    const rim = this.rim(w, r, X, Y, Z)!; for (const [x, y, z] of shell) if (y < 4 || r.int(2)) { const p: V = [X + x, Y + y, Z + z]; if (solid(w.get(...p)) && this.edge(w, ...p)) w.set(...p, rim); } return true; // ponytail: замерзание воды в холоде не считаем — водяные озёра есть только в серных пещерах
  }
}
