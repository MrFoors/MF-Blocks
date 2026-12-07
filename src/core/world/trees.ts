// Деревья из саженцев — как в Minecraft Java 26.3 (TreeGrower, TreeFeature, TreeFeatures; ствол: StraightTrunkPlacer, FancyTrunkPlacer,
// ForkingTrunkPlacer, CherryTrunkPlacer, PoplarTrunkPlacer; крона: Blob, Fancy, Spruce, Acacia, Cherry, Poplar FoliagePlacer;
// TwoLayersFeatureSize; BeehiveDecorator, ShelfMushroomDecorator). Правила и числа — из кода игры, код написан заново.
// Большие из 4 саженцев 2×2: DarkOakTrunkPlacer + DarkOakFoliagePlacer (тёмный и бледный дуб), GiantTrunkPlacer + MegaPineFoliagePlacer
// (большая ель и сосна, подзол вокруг — AlterGroundDecorator), MegaJungleTrunkPlacer + MegaJungleFoliagePlacer (лианы — Trunk/LeaveVineDecorator);
// азалия (костной мукой): BendingTrunkPlacer + RandomSpreadFoliagePlacer, под ней корнистая земля. Мангровое: UpwardsBranchingTrunkPlacer, MangroveRootPlacer (корни до грязи, мох сверху), RandomSpreadFoliagePlacer,
// Leave­Vine и AttachedToLeaves (свисающие ростки), улей 1 %; росток мангра растёт без света, висящий — только взрослеет.
import { parse, str } from './blocks.ts';

type V = [number, number, number];
type Get = (x: number, y: number, z: number) => string | undefined;
const H4: [string, number, number][] = [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]]; // Direction.Plane.HORIZONTAL
const nameOf = (s: string | undefined) => s ? parse(s).name : '';
const LOGS = /(_log|_wood|_stem|_hyphae)$/;
// тег replaceable_by_trees: листва, мелкие цветы, трава, папоротник, лианы, вода, водоросли…
const REPL = /_leaves$|^(dandelion|poppy|blue_orchid|allium|azure_bluet|red_tulip|orange_tulip|white_tulip|pink_tulip|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|closed_eyeblossom|open_eyeblossom|golden_dandelion|pale_moss_carpet|short_grass|fern|dead_bush|vine|glow_lichen|sunflower|lilac|rose_bush|peony|tall_grass|large_fern|hanging_roots|pitcher_plant|water|seagrass|tall_seagrass|bush|firefly_bush|warped_roots|nether_sprouts|crimson_roots|leaf_litter|short_dry_grass|tall_dry_grass|shelf_mushroom)$/;
const SOILKEEP = /^(dirt|coarse_dirt|rooted_dirt|grass_block|podzol|mycelium|mud|muddy_mangrove_roots|moss_block|pale_moss_block)$/; // cannot_replace_below_tree_trunk
const FLOWERS = /^(dandelion|poppy|blue_orchid|allium|azure_bluet|red_tulip|orange_tulip|white_tulip|pink_tulip|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|sunflower|lilac|rose_bush|peony|pink_petals|wildflowers|flowering_azalea|flowering_azalea_leaves|cherry_leaves|mangrove_propagule|pitcher_plant|chorus_flower|spore_blossom|closed_eyeblossom|open_eyeblossom|golden_dandelion|cactus_flower)$/; // тег flowers

type Attach = { pos: V, radiusOff: number, heightOff: number, double: boolean };
type Tree = {
  log: string, leaves: () => string, trunk: [number, number, number], size: [number, number, number, number?], // TwoLayersFeatureSize(limit, lower, upper, minClipped)
  place: (t: Grow, h: number, o: V) => Attach[], foliageH: (t: Grow, h: number) => number, radius: (t: Grow, trunkH: number) => number,
  offset: (t: Grow) => number, foliage: (t: Grow, a: Attach, fh: number, r: number, off: number) => void, ignoreVines?: boolean, deco?: ((t: Grow) => void)[],
  sizeAt?: (h: number, yo: number) => number, soil?: string, through?: RegExp, roots?: [number, number], // ствол проходит сквозь (UpwardsBranching); корни: подъём ствола // ThreeLayersFeatureSize; что под стволом (азалия — корнистая земля)
};

/** одно выращивание дерева: что ставим (стволы, листва, украшения) — сначала в память, потом в мир */
class Grow {
  logs: V[] = []; leaves = new Map<string, V>(); set = new Map<string, string>();
  get: Get; rnd: () => number; tree: Tree;
  constructor(get: Get, rnd: () => number, tree: Tree) { this.get = get; this.rnd = rnd; this.tree = tree; }
  int(n: number) { return Math.floor(this.rnd() * n); }
  uni(a: number, b: number) { return a + this.int(b - a + 1); }
  at(p: V) { const k = p.join(','); return this.set.has(k) ? this.set.get(k) || undefined : this.get(p[0], p[1], p[2]); }
  put(p: V, s: string) { this.set.set(p.join(','), s); }
  valid(p: V) { const s = this.at(p); return !s || REPL.test(nameOf(s)); } // TreeFeature.validTreePos
  airOrLeaves(p: V) { const s = this.at(p); return !s || /_leaves$/.test(nameOf(s)); }
  free(p: V) { return this.trunkOk(p) || LOGS.test(nameOf(this.at(p))); } // TrunkPlacer.isFree
  below(p: V) { const s = this.at(p); if (this.tree.soil) this.put(p, this.tree.soil); else if (!SOILKEEP.test(nameOf(s))) this.put(p, 'minecraft:dirt'); } // SOIL_BENEATH_TREE: не земля — станет землёй
  trunkOk(p: V) { return this.valid(p) || !!this.tree.through && this.tree.through.test(nameOf(this.at(p))); }
  log(p: V, axis = 'y') { if (!this.trunkOk(p)) return false; this.put(p, str(this.tree.log, { axis })); this.logs.push(p); return true; }
  leaf(p: V) { // FoliagePlacer.tryPlaceLeaf
    const s = this.at(p); if (s && parse(s).props.persistent === 'true' || !this.valid(p)) return false;
    const n = this.tree.leaves(), w = /^minecraft:water\[level=0\]/.test(s || '') ? 'true' : 'false';
    this.put(p, n.replace('waterlogged=false', 'waterlogged=' + w)); this.leaves.set(p.join(','), p); return true;
  }
  /** FoliagePlacer.placeLeavesRow (skip — shouldSkipLocation по |dx|, |dz|) */
  row(o: V, r: number, y: number, dbl: boolean, skip: (dx: number, y: number, dz: number, r: number) => boolean, signed?: (dx: number, y: number, dz: number, r: number) => boolean) {
    const off = dbl ? 1 : 0;
    for (let dx = -r; dx <= r + off; dx++) for (let dz = -r; dz <= r + off; dz++) {
      if (signed?.(dx, y, dz, r)) continue;
      const ax = dbl ? Math.min(Math.abs(dx), Math.abs(dx - 1)) : Math.abs(dx), az = dbl ? Math.min(Math.abs(dz), Math.abs(dz - 1)) : Math.abs(dz);
      if (!skip(ax, y, az, r)) this.leaf([o[0] + dx, o[1] + y, o[2] + dz]);
    }
  }
  /** placeLeavesRowWithHangingLeavesBelow (вишня): по краю ряда — свисающая листва */
  rowHanging(o: V, r: number, y: number, dbl: boolean, skip: (dx: number, y: number, dz: number, r: number) => boolean, ch: number, ext: number) {
    this.row(o, r, y, dbl, skip);
    const off = dbl ? 1 : 0, logPos: V = [o[0], o[1] - 1, o[2]];
    for (let i = 0; i < 4; i++) {
      const along = H4[i], to = H4[(i + 1) % 4], toPos = to[1] + to[2] > 0, oe = toPos ? r + off : r;
      const p: V = [o[0] + to[1] * oe - along[1] * r, o[1] + y - 1, o[2] + to[2] * oe - along[2] * r];
      for (let k = -r; k < r + off; k++) {
        const above = this.leaves.has([p[0], p[1] + 1, p[2]].join(','));
        if (above && this.ext(ch, logPos, p)) this.ext(ext, logPos, [p[0], p[1] - 1, p[2]]);
        p[0] += along[1]; p[2] += along[2];
      }
    }
  }
  private ext(ch: number, logPos: V, p: V) { if (Math.abs(p[0] - logPos[0]) + Math.abs(p[1] - logPos[1]) + Math.abs(p[2] - logPos[2]) >= 7) return false; return this.rnd() > ch ? false : this.leaf([...p] as V); }
}

const blobSkip = (t: Grow) => (dx: number, y: number, dz: number, r: number) => dx === r && dz === r && (t.int(2) === 0 || y === 0);
const blob = (h: number) => ({ // BlobFoliagePlacer(radius, 0, height)
  foliageH: () => h,
  foliage: (t: Grow, a: Attach, fh: number, r: number, off: number) => { for (let yo = off; yo >= off - (fh + a.heightOff); yo--) t.row(a.pos, Math.max(r + a.radiusOff - 1 - Math.trunc(yo / 2), 0), yo, a.double, blobSkip(t)); },
});
const straight = (t: Grow, h: number, o: V): Attach[] => { t.below([o[0], o[1] - 1, o[2]]); for (let y = 0; y < h; y++) t.log([o[0], o[1] + y, o[2]]); return [{ pos: [o[0], o[1] + h, o[2]], radiusOff: 0, heightOff: 0, double: false }]; };
const leavesOf = (n: string) => () => `minecraft:${n}[distance=7,persistent=false,waterlogged=false]`;

// ─── ствол «большого дуба» (FancyTrunkPlacer) ─────────────────────────────
function fancyTrunk(t: Grow, treeH: number, o: V): Attach[] {
  const height = treeH + 2, trunkH = Math.floor(height * .618); t.below([o[0], o[1] - 1, o[2]]);
  const clusters = Math.min(1, Math.floor(1.382 + Math.pow(height / 13, 2))), trunkTop = o[1] + trunkH;
  const coords: { pos: V, base: number }[] = [{ pos: [o[0], o[1] + height - 5, o[2]], base: trunkTop }];
  const shape = (y: number) => { if (y < height * .3) return -1; const r = height / 2, adj = r - y; let d = Math.sqrt(r * r - adj * adj); if (adj === 0) d = r; else if (Math.abs(adj) >= r) return 0; return d * .5; };
  const limb = (a: V, b: V, place: boolean) => {
    if (!place && a.join() === b.join()) return true;
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], steps = Math.max(Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2])), s = d.map(v => v / steps);
    for (let i = 0; i <= steps; i++) {
      const p: V = [a[0] + Math.floor(.5 + i * s[0]), a[1] + Math.floor(.5 + i * s[1]), a[2] + Math.floor(.5 + i * s[2])];
      if (place) { const xd = Math.abs(p[0] - a[0]), zd = Math.abs(p[2] - a[2]), m = Math.max(xd, zd); t.log(p, m > 0 ? (xd === m ? 'x' : 'z') : 'y'); }
      else if (!t.free(p)) return false;
    }
    return true;
  };
  for (let ry = height - 5; ry >= 0; ry--) {
    const ts = shape(ry); if (ts < 0) continue;
    for (let i = 0; i < clusters; i++) {
      const r = ts * (t.rnd() + .328), ang = t.rnd() * 2 * Math.PI;
      const cs: V = [o[0] + Math.floor(r * Math.sin(ang) + .5), o[1] + ry - 1, o[2] + Math.floor(r * Math.cos(ang) + .5)];
      if (limb(cs, [cs[0], cs[1] + 5, cs[2]], false)) {
        const dx = o[0] - cs[0], dz = o[2] - cs[2], bh = cs[1] - Math.sqrt(dx * dx + dz * dz) * .381, bt = bh > trunkTop ? trunkTop : Math.trunc(bh);
        if (limb([o[0], bt, o[2]], cs, false)) coords.push({ pos: cs, base: bt });
      }
    }
  }
  limb(o, [o[0], o[1] + trunkH, o[2]], true);
  const trim = (ly: number) => ly >= height * .2;
  for (const c of coords) if (!(c.pos[0] === o[0] && c.pos[1] === c.base && c.pos[2] === o[2]) && trim(c.base - o[1])) limb([o[0], c.base, o[2]], c.pos, true);
  return coords.filter(c => trim(c.base - o[1])).map(c => ({ pos: c.pos, radiusOff: 0, heightOff: 0, double: false }));
}
// ─── акация (ForkingTrunkPlacer + AcaciaFoliagePlacer) ─────────────────────
function forking(t: Grow, h: number, o: V): Attach[] {
  t.below([o[0], o[1] - 1, o[2]]); const out: Attach[] = [];
  const lean = H4[t.int(4)], leanH = h - t.int(4) - 1; let leanSteps = 3 - t.int(3), x = o[0], z = o[2], ey = -1;
  for (let yo = 0; yo < h; yo++) { if (yo >= leanH && leanSteps > 0) { x += lean[1]; z += lean[2]; leanSteps--; } if (t.log([x, o[1] + yo, z])) ey = o[1] + yo + 1; }
  if (ey >= 0) out.push({ pos: [x, ey, z], radiusOff: 1, heightOff: 0, double: false });
  x = o[0]; z = o[2]; const br = H4[t.int(4)];
  if (br !== lean) {
    let yo = leanH - t.int(2) - 1, steps = 1 + t.int(3); ey = -1;
    for (; yo < h && steps > 0; steps--) { if (yo >= 1) { x += br[1]; z += br[2]; if (t.log([x, o[1] + yo, z])) ey = o[1] + yo + 1; } yo++; }
    if (ey >= 0) out.push({ pos: [x, ey, z], radiusOff: 0, heightOff: 0, double: false });
  }
  return out;
}
function acaciaLeaves(t: Grow, a: Attach, fh: number, r: number, off: number) {
  const p: V = [a.pos[0], a.pos[1] + off, a.pos[2]], f = fh + a.heightOff;
  const skip = (dx: number, y: number, dz: number, cr: number) => y === 0 ? (dx > 1 || dz > 1) && dx !== 0 && dz !== 0 : dx === cr && dz === cr && cr > 0;
  t.row(p, r + a.radiusOff, -1 - f, a.double, skip); t.row(p, r - 1, -f, a.double, skip); t.row(p, r + a.radiusOff - 1, 0, a.double, skip);
}
// ─── ель (StraightTrunkPlacer + SpruceFoliagePlacer) ───────────────────────
function spruceLeaves(t: Grow, a: Attach, fh: number, r: number, off: number) {
  let cr = t.int(2), max = 1, min = 0;
  const skip = (dx: number, _y: number, dz: number, rr: number) => dx === rr && dz === rr && rr > 0;
  for (let yo = off; yo >= -(fh + a.heightOff); yo--) {
    t.row(a.pos, cr, yo, a.double, skip);
    if (cr >= max) { cr = min; min = 1; max = Math.min(max + 1, r + a.radiusOff); } else cr++;
  }
}
// ─── вишня (CherryTrunkPlacer + CherryFoliagePlacer) ───────────────────────
function cherryTrunk(t: Grow, h: number, o: V): Attach[] {
  t.below([o[0], o[1] - 1, o[2]]);
  const first = Math.max(0, h - 1 + t.uni(-4, -3)); let second = Math.max(0, h - 1 + t.uni(-4, -4)); if (second >= first) second++;
  const count = 1 + t.int(3), middle = count === 3, both = count >= 2;
  const trunkH = middle ? h : both ? Math.max(first, second) + 1 : first + 1;
  for (let y = 0; y < trunkH; y++) t.log([o[0], o[1] + y, o[2]]);
  const out: Attach[] = []; if (middle) out.push({ pos: [o[0], o[1] + trunkH, o[2]], radiusOff: 0, heightOff: 0, double: false });
  const dir = H4[t.int(4)], side = dir[1] !== 0 ? 'x' : 'z';
  const branch = (d: [string, number, number], from: number, cont: boolean): Attach => {
    const p: V = [o[0], o[1] + from, o[2]], endY = h - 1 + t.uni(-1, 0), away = cont || endY < from, dist = t.uni(2, 4) + (away ? 1 : 0);
    const end: V = [o[0] + d[1] * dist, o[1] + endY, o[2] + d[2] * dist];
    for (let i = 0; i < (away ? 2 : 1); i++) { p[0] += d[1]; p[2] += d[2]; t.log([...p] as V, side); }
    const vd = end[1] > p[1] ? 1 : -1;
    for (;;) {
      const dist2 = Math.abs(p[0] - end[0]) + Math.abs(p[1] - end[1]) + Math.abs(p[2] - end[2]);
      if (dist2 === 0) return { pos: [end[0], end[1] + 1, end[2]], radiusOff: 0, heightOff: 0, double: false };
      const up = t.rnd() < Math.abs(end[1] - p[1]) / dist2;
      if (up) p[1] += vd; else { p[0] += d[1]; p[2] += d[2]; }
      t.log([...p] as V, up ? 'y' : side);
    }
  };
  out.push(branch(dir, first, first < trunkH - 1));
  if (both) out.push(branch(H4[(H4.indexOf(dir) + 2) % 4], second, second < trunkH - 1));
  return out;
}
function cherryLeaves(t: Grow, a: Attach, fh: number, r: number, off: number) {
  const p: V = [a.pos[0], a.pos[1] + off, a.pos[2]], cr = r + a.radiusOff - 1, f = fh + a.heightOff;
  const skip = (dx: number, y: number, dz: number, rr: number) => {
    if (y === -1 && (dx === rr || dz === rr) && t.rnd() < .25) return true;
    const corner = dx === rr && dz === rr; return rr > 2 ? corner || dx + dz > rr * 2 - 2 && t.rnd() < .5 : corner && t.rnd() < .5;
  };
  t.row(p, cr - 2, f - 3, a.double, skip); t.row(p, cr - 1, f - 4, a.double, skip);
  for (let y = f - 5; y >= 0; y--) t.row(p, cr, y, a.double, skip);
  t.rowHanging(p, cr, -1, a.double, skip, 1 / 6, 1 / 3); t.rowHanging(p, cr - 1, -2, a.double, skip, 1 / 6, 1 / 3);
}
// ─── тополь (PoplarTrunkPlacer + PoplarFoliagePlacer) ──────────────────────
function poplarTrunk(t: Grow, h: number, o: V): Attach[] {
  t.below([o[0], o[1] - 1, o[2]]); const upTo = h - 4;
  for (let y = 0; y < h; y++) {
    t.log([o[0], o[1] + y, o[2]]);
    const dirs = [...H4]; for (let i = dirs.length - 1; i > 0; i--) { const j = t.int(i + 1); [dirs[i], dirs[j]] = [dirs[j], dirs[i]]; }
    if (upTo - 1 === y) { const n = t.uni(1, 4); for (let i = 0; i < n; i++) t.log([o[0] + dirs[i][1], o[1] + y, o[2] + dirs[i][2]], dirs[i][1] ? 'x' : 'z'); }
  }
  return [{ pos: [o[0], o[1] + upTo, o[2]], radiusOff: 0, heightOff: 0, double: false }];
}
function poplarLeaves(t: Grow, a: Attach, fh: number, r: number, off: number) {
  const p: V = [a.pos[0], a.pos[1] + off, a.pos[2]], cr = r + a.radiusOff - 1, flip = t.rnd() < .5, f = fh + a.heightOff;
  const partial = (y: number) => f - 1 === y || f - 2 === y;
  const cut = (dx: number, dz: number, rr: number, part: boolean) => (flip ? dx > 0 && dz > 0 || dz < 0 && dx < 0 : dx > 0 && dz < 0 || dz > 0 && dx < 0) ? rr - 1 : part ? rr + 1 : rr;
  const inside = (rr: number, ax: number, az: number, c: number, extra: number) => ax + az <= rr * 2 - (c + extra);
  const row = (rr: number, y: number) => { for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) {
    const part = partial(y), ax = Math.abs(dx), az = Math.abs(dz);
    if (part && (ax === rr || az === rr)) continue;
    if (inside(rr, ax, az, cut(dx, dz, rr, part), t.rnd() <= .15 ? 1 : 0)) t.leaf([p[0] + dx, p[1] + y, p[2] + dz]);
  } };
  row(cr - 2, f - 1); row(cr - 1, f - 2); row(cr - 1, f - 3);
  for (let y = f - 4; y >= 1; y--) row(cr, y);
  { const y = f - 4; for (let dx = -cr; dx <= cr; dx++) for (let dz = -cr; dz <= cr; dz++) { // ветки-брёвна внутри кроны
    const ax = Math.abs(dx), az = Math.abs(dz);
    if (inside(cr, ax, az, cut(dx, dz, cr, partial(y)), 2) && (az === 0 && cr - ax >= 4 || ax === 0 && cr - az >= 4)) {
      const q: V = [p[0] + dx, p[1] + y, p[2] + dz], k = q.join(','); if (t.leaves.has(k)) { t.leaves.delete(k); t.put(q, str(t.tree.log, { axis: az === 0 ? 'x' : 'z' })); t.logs.push(q); }
    } } }
  row(cr - 1, 0); row(Math.min(2, Math.max(1, cr - 2)), -1);
}

// ─── тёмный и бледный дуб (DarkOakTrunkPlacer + DarkOakFoliagePlacer) ─────
function darkTrunk(t: Grow, h: number, o: V): Attach[] {
  const out: Attach[] = []; for (const [a, c] of [[0, 0], [1, 0], [0, 1], [1, 1]]) t.below([o[0] + a, o[1] - 1, o[2] + c]);
  const lean = H4[t.int(4)], leanH = h - t.int(4); let steps = 2 - t.int(3), tx = o[0], tz = o[2]; const ey = o[1] + h - 1;
  for (let dy = 0; dy < h; dy++) {
    if (dy >= leanH && steps > 0) { tx += lean[1]; tz += lean[2]; steps--; }
    const p: V = [tx, o[1] + dy, tz]; if (t.airOrLeaves(p)) for (const [a, c] of [[0, 0], [1, 0], [0, 1], [1, 1]]) t.log([p[0] + a, p[1], p[2] + c]);
  }
  out.push({ pos: [tx, ey, tz], radiusOff: 0, heightOff: 0, double: true });
  for (let ox = -1; ox <= 2; ox++) for (let oz = -1; oz <= 2; oz++) if ((ox < 0 || ox > 1 || oz < 0 || oz > 1) && t.int(3) <= 0) {
    const len = t.int(3) + 2; for (let by = 0; by < len; by++) t.log([o[0] + ox, ey - by - 1, o[2] + oz]);
    out.push({ pos: [o[0] + ox, ey, o[2] + oz], radiusOff: 0, heightOff: 0, double: false });
  }
  return out;
}
function darkLeaves(t: Grow, a: Attach, _fh: number, r: number, off: number) {
  const p: V = [a.pos[0], a.pos[1] + off, a.pos[2]], d = a.double;
  const skip = (dx: number, y: number, dz: number, rr: number) => y === -1 && !d ? dx === rr && dz === rr : y === 1 ? dx + dz > rr * 2 - 2 : false;
  const signed = (dx: number, y: number, dz: number, rr: number) => !(y !== 0 || !d || dx !== -rr && dx < rr || dz !== -rr && dz < rr); // углы среднего ряда у двойного ствола
  if (d) { t.row(p, r + 2, -1, d, skip, signed); t.row(p, r + 3, 0, d, skip, signed); t.row(p, r + 2, 1, d, skip, signed); if (t.rnd() < .5) t.row(p, r, 2, d, skip, signed); }
  else { t.row(p, r + 2, -1, d, skip, signed); t.row(p, r + 1, 0, d, skip, signed); }
}
// ─── большая ель и сосна (GiantTrunkPlacer + MegaPineFoliagePlacer) ─────────
function giantTrunk(t: Grow, h: number, o: V): Attach[] {
  for (const [a, c] of [[0, 0], [1, 0], [0, 1], [1, 1]]) t.below([o[0] + a, o[1] - 1, o[2] + c]);
  const lf = (a: number, y: number, c: number) => { const p: V = [o[0] + a, o[1] + y, o[2] + c]; if (t.free(p)) t.log(p); };
  for (let hh = 0; hh < h; hh++) { lf(0, hh, 0); if (hh < h - 1) { lf(1, hh, 0); lf(1, hh, 1); lf(0, hh, 1); } }
  return [{ pos: [o[0], o[1] + h, o[2]], radiusOff: 0, heightOff: 0, double: true }];
}
const roundSkip = (dx: number, _y: number, dz: number, r: number) => dx + dz >= 7 ? true : dx * dx + dz * dz > r * r;
function megaPineLeaves(t: Grow, a: Attach, fh: number, r: number, off: number) {
  let prev = 0; const f = fh + a.heightOff;
  for (let yy = a.pos[1] - f + off; yy <= a.pos[1] + off; yy++) {
    const yo = a.pos[1] - yy, smooth = r + a.radiusOff + Math.floor(yo / f * 3.5), jag = yo > 0 && smooth === prev && (yy & 1) === 0 ? smooth + 1 : smooth;
    t.row([a.pos[0], yy, a.pos[2]], jag, 0, a.double, roundSkip); prev = smooth;
  }
}
/** AlterGroundDecorator: подзол кругами вокруг низа ствола */
function podzol(t: Grow) {
  const minY = Math.min(...t.logs.map(p => p[1])), base = t.logs.filter(p => p[1] === minY);
  const at = (p: V) => { for (let dy = 2; dy >= -3; dy--) { const q: V = [p[0], p[1] + dy, p[2]], s = t.at(q);
    if (s && /^(dirt|coarse_dirt|rooted_dirt|mud|muddy_mangrove_roots|moss_block|pale_moss_block|grass_block|podzol|mycelium)$/.test(nameOf(s))) { t.put(q, 'minecraft:podzol[snowy=false]'); break; }
    if (s && dy < 0) break; } };
  const circle = (c: V) => { for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (Math.abs(x) !== 2 || Math.abs(z) !== 2) at([c[0] + x, c[1], c[2] + z]); };
  for (const p of base) {
    circle([p[0] - 1, p[1], p[2] - 1]); circle([p[0] + 2, p[1], p[2] - 1]); circle([p[0] - 1, p[1], p[2] + 2]); circle([p[0] + 2, p[1], p[2] + 2]);
    for (let i = 0; i < 5; i++) { const pl = t.int(64), xx = pl % 8, zz = Math.floor(pl / 8); if (xx === 0 || xx === 7 || zz === 0 || zz === 7) circle([p[0] - 3 + xx, p[1], p[2] - 3 + zz]); }
  }
}
// ─── большие джунгли (MegaJungleTrunkPlacer + MegaJungleFoliagePlacer) ──────
function megaJungleTrunk(t: Grow, h: number, o: V): Attach[] {
  const out = giantTrunk(t, h, o);
  for (let bh = h - 2 - t.int(4); bh > Math.trunc(h / 2); bh -= 2 + t.int(4)) {
    const ang = t.rnd() * Math.PI * 2; let bx = 0, bz = 0;
    for (let b = 0; b < 5; b++) { bx = Math.trunc(1.5 + Math.cos(ang) * b); bz = Math.trunc(1.5 + Math.sin(ang) * b); t.log([o[0] + bx, o[1] + bh - 3 + Math.trunc(b / 2), o[2] + bz]); }
    out.push({ pos: [o[0] + bx, o[1] + bh, o[2] + bz], radiusOff: -2, heightOff: 0, double: false });
  }
  return out;
}
function megaJungleLeaves(t: Grow, a: Attach, fh: number, r: number, off: number) {
  const lh = (a.double ? fh : 1 + t.int(2)) + a.heightOff;
  for (let yo = off; yo >= off - lh; yo--) t.row(a.pos, r + a.radiusOff + 1 - yo, yo, a.double, roundSkip);
}
const VINE: [string, number, number, string][] = [['west', -1, 0, 'east'], ['east', 1, 0, 'west'], ['north', 0, -1, 'south'], ['south', 0, 1, 'north']];
const vine = (face: string) => `minecraft:vine[east=${face === 'east'},north=${face === 'north'},south=${face === 'south'},up=false,west=${face === 'west'}]`;
/** TrunkVineDecorator + LeaveVineDecorator(0.25): лианы на стволе и свисающие с листвы */
function jungleVines(t: Grow) {
  for (const p of t.logs) for (const [, a, c, face] of VINE) if (t.int(3) > 0) { const q: V = [p[0] + a, p[1], p[2] + c]; if (!t.at(q)) t.put(q, vine(face)); }
  for (const p of [...t.leaves.values()]) for (const [, a, c, face] of VINE) if (t.rnd() < .25) { const q: V = [p[0] + a, p[1], p[2] + c];
    if (!t.at(q)) { t.put(q, vine(face)); for (let n = 4, b: V = [q[0], q[1] - 1, q[2]]; !t.at(b) && n > 0; n--, b = [b[0], b[1] - 1, b[2]]) t.put(b, vine(face)); } }
}
// ─── азалия (BendingTrunkPlacer + RandomSpreadFoliagePlacer) ─────────────
function bending(t: Grow, h: number, o: V): Attach[] {
  const dir = H4[t.int(4)], logH = h - 1, p: V = [...o]; t.below([o[0], o[1] - 1, o[2]]); const out: Attach[] = [];
  for (let i = 0; i <= logH; i++) { if (i + 1 >= logH + t.int(2)) { p[0] += dir[1]; p[2] += dir[2]; } if (t.valid(p)) t.log([...p] as V); if (i >= 3) out.push({ pos: [...p] as V, radiusOff: 0, heightOff: 0, double: false }); p[1]++; }
  const len = t.uni(1, 2);
  for (let i = 0; i <= len; i++) { if (t.valid(p)) t.log([...p] as V); out.push({ pos: [...p] as V, radiusOff: 0, heightOff: 0, double: false }); p[0] += dir[1]; p[2] += dir[2]; }
  return out;
}
const spreadLeaves70 = (t: Grow, a: Attach, fh: number, r: number) => spread(t, a, fh, r, 70);
const spreadLeaves = (t: Grow, a: Attach, fh: number, r: number) => spread(t, a, fh, r, 50); // RandomSpreadFoliagePlacer: попыток 50 (азалия), 70 (мангровое)
function spread(t: Grow, a: Attach, fh: number, r: number, n: number) {
  for (let i = 0; i < n; i++) t.leaf([a.pos[0] + t.int(r) - t.int(r), a.pos[1] + t.int(fh) - t.int(fh), a.pos[2] + t.int(r) - t.int(r)]);
}
// ─── мангровое (UpwardsBranchingTrunkPlacer + MangroveRootPlacer) ──────────
const upwards = (steps: [number, number]) => (t: Grow, h: number, o: V): Attach[] => {
  const out: Attach[] = [];
  for (let hp = 0; hp < h; hp++) {
    const cy = o[1] + hp;
    if (t.log([o[0], cy, o[2]]) && hp < h - 1 && t.rnd() < .5) {
      const dir = H4[t.int(4)], len = t.uni(0, 1), bpos = Math.max(0, len - t.uni(0, 1) - 1); let bs = t.uni(steps[0], steps[1]);
      let along = cy + bpos, lx = o[0], lz = o[2];
      for (let i = bpos; i < h && bs > 0; i++, bs--) if (i >= 1) {
        const py = cy + i; lx += dir[1]; lz += dir[2]; along = py;
        if (t.log([lx, py, lz])) along = py + 1;
        out.push({ pos: [lx, py, lz], radiusOff: 0, heightOff: 0, double: false });
      }
      if (along - cy > 1) { out.push({ pos: [lx, along, lz], radiusOff: 0, heightOff: 0, double: false }); out.push({ pos: [lx, along - 2, lz], radiusOff: 0, heightOff: 0, double: false }); }
    }
    if (hp === h - 1) out.push({ pos: [o[0], cy + 1, o[2]], radiusOff: 0, heightOff: 0, double: false });
  }
  return out;
};
const ROOT_THRU = /^(mud|muddy_mangrove_roots|mangrove_roots|moss_carpet|vine|mangrove_propagule|snow)$/;
/** MangroveRootPlacer: от саженца до низа ствола — корни; в 4 стороны отростки вниз и в сторону (до 15, шире 8 — только вниз); в грязи — грязные корни */
function mangroveRoots(t: Grow, o: V, trunk: V) {
  const can = (p: V) => t.valid(p) || ROOT_THRU.test(nameOf(t.at(p)));
  for (let y = o[1]; y < trunk[1]; y++) if (!can([o[0], y, o[2]])) return false;
  const all: V[] = [[trunk[0], trunk[1] - 1, trunk[2]]];
  const sim = (p: V, d: [string, number, number], acc: V[], layer: number): boolean => {
    if (layer === 15 || acc.length > 15) return false;
    const below: V = [p[0], p[1] - 1, p[2]], next: V = [p[0] + d[1], p[1], p[2] + d[2]], w = Math.abs(p[0] - trunk[0]) + Math.abs(p[1] - trunk[1]) + Math.abs(p[2] - trunk[2]);
    const opts: V[] = w > 5 && w <= 8 ? (t.rnd() < .2 ? [below, [next[0], next[1] - 1, next[2]]] : [below]) : w > 8 ? [below] : t.rnd() < .2 ? [below] : t.rnd() < .5 ? [next] : [below];
    for (const q of opts) if (can(q)) { acc.push(q); if (!sim(q, d, acc, layer + 1)) return false; }
    return true;
  };
  for (const d of H4) { const p: V = [trunk[0] + d[1], trunk[1], trunk[2] + d[2]], acc: V[] = []; if (!sim(p, d, acc, 0)) return false; all.push(...acc, p); }
  for (const p of all) {
    const s = t.at(p), wet = !!s && (/^minecraft:water\b/.test(s) || s.includes('waterlogged=true'));
    if (/^(mud|muddy_mangrove_roots)$/.test(nameOf(s))) { t.put(p, 'minecraft:muddy_mangrove_roots[axis=y]'); continue; }
    if (!can(p)) continue;
    t.put(p, `minecraft:mangrove_roots[waterlogged=${wet}]`);
    const up: V = [p[0], p[1] + 1, p[2]]; if (t.rnd() < .5 && !t.at(up)) t.put(up, 'minecraft:moss_carpet');
  }
  return true;
}
/** LeaveVineDecorator(0.125) + AttachedToLeavesDecorator: висящие ростки мангра под листвой (нужно 2 пустых, не ближе 1 друг к другу) */
function mangroveDeco(t: Grow) {
  const lv = [...t.leaves.values()];
  for (const p of lv) for (const [, a, c, face] of VINE) if (t.rnd() < .125) { const q: V = [p[0] + a, p[1], p[2] + c];
    if (!t.at(q)) { t.put(q, vine(face)); for (let n = 4, b: V = [q[0], q[1] - 1, q[2]]; !t.at(b) && n > 0; n--, b = [b[0], b[1] - 1, b[2]]) t.put(b, vine(face)); } }
  const ban = new Set<string>();
  for (let i = lv.length - 1; i > 0; i--) { const j = t.int(i + 1); [lv[i], lv[j]] = [lv[j], lv[i]]; }
  for (const p of lv) { const q: V = [p[0], p[1] - 1, p[2]];
    if (ban.has(q.join()) || !(t.rnd() < .14) || t.at(q) || t.at([p[0], p[1] - 2, p[2]])) continue;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) ban.add([q[0] + a, q[1], q[2] + c].join());
    t.put(q, `minecraft:mangrove_propagule[age=${t.uni(0, 4)},hanging=true,stage=0,waterlogged=false]`); }
  if (t.rnd() < .01) beehive(t);
}
// ─── породы (TreeFeatures) ─────────────────────────────────────────────────
const blobTree = (log: string, leaves: string, a: number, b: number, c: number, r: number): Tree => ({ log, leaves: leavesOf(leaves), trunk: [a, b, c], size: [1, 0, 1], place: straight, radius: () => r, offset: () => 0, ...blob(3) });
const TREES: Record<string, Tree> = {
  oak: blobTree('oak_log', 'oak_leaves', 4, 2, 0, 2),
  fancy_oak: { log: 'oak_log', leaves: leavesOf('oak_leaves'), trunk: [3, 11, 0], size: [0, 0, 0, 4], place: fancyTrunk, radius: () => 2, offset: () => 4,
    foliageH: () => 4, foliage: (t, a, fh, r, off) => { for (let yo = off; yo >= off - fh; yo--) t.row(a.pos, r + (yo !== off && yo !== off - fh ? 1 : 0), yo, a.double, (dx, _y, dz, rr) => (dx + .5) ** 2 + (dz + .5) ** 2 > rr * rr); } },
  birch: blobTree('birch_log', 'birch_leaves', 5, 2, 0, 2),
  jungle: blobTree('jungle_log', 'jungle_leaves', 4, 8, 0, 2),
  spruce: { log: 'spruce_log', leaves: leavesOf('spruce_leaves'), trunk: [5, 2, 1], size: [2, 0, 2], place: straight, radius: t => t.uni(2, 3), offset: t => t.uni(0, 2),
    foliageH: (t, h) => Math.max(4, h - t.uni(1, 2)), foliage: spruceLeaves },
  acacia: { log: 'acacia_log', leaves: leavesOf('acacia_leaves'), trunk: [5, 2, 2], size: [1, 0, 2], place: forking, radius: () => 2, offset: () => 0, foliageH: () => 0, foliage: acaciaLeaves },
  cherry: { log: 'cherry_log', leaves: leavesOf('cherry_leaves'), trunk: [7, 1, 0], size: [1, 0, 2], place: cherryTrunk, radius: () => 4, offset: () => 0, foliageH: () => 5, foliage: cherryLeaves },
};
const poplar = (leaves: string): Tree => ({ log: 'poplar_log', leaves: leavesOf(leaves), trunk: [7, 4, 0], size: [1, 0, 2], place: poplarTrunk,
  radius: t => { const w = t.int(12); return w < 5 ? 5 : w < 10 ? 6 : w < 11 ? 7 : 8; }, offset: () => 0, foliageH: t => t.uni(5, 6), foliage: poplarLeaves });
for (const c of ['red', 'orange', 'yellow']) TREES[c + '_poplar'] = poplar(c + '_poplar_leaves');
const three = (h: number, yo: number) => yo < 1 ? 0 : yo >= h - 1 ? 2 : 1; // ThreeLayersFeatureSize(1, 1, 0, 1, 2)
for (const n of ['dark_oak', 'pale_oak']) TREES[n] = { log: n + '_log', leaves: leavesOf(n + '_leaves'), trunk: [6, 2, 1], size: [1, 0, 1], sizeAt: three, place: darkTrunk, radius: () => 0, offset: () => 0, foliageH: () => 4, foliage: darkLeaves, ignoreVines: true };
const megaPine = (a: number, b: number): Tree => ({ log: 'spruce_log', leaves: leavesOf('spruce_leaves'), trunk: [13, 2, 14], size: [1, 1, 2], place: giantTrunk, radius: () => 0, offset: () => 0, foliageH: t => t.uni(a, b), foliage: megaPineLeaves, deco: [podzol] });
TREES.mega_spruce = megaPine(13, 17); TREES.mega_pine = megaPine(3, 7);
TREES.mega_jungle = { log: 'jungle_log', leaves: leavesOf('jungle_leaves'), trunk: [10, 2, 19], size: [1, 1, 2], place: megaJungleTrunk, radius: () => 2, offset: () => 0, foliageH: () => 2, foliage: megaJungleLeaves, deco: [jungleVines] };
const mangrove = (trunk: [number, number, number], steps: [number, number], roots: [number, number], limit: number): Tree => ({ log: 'mangrove_log', leaves: leavesOf('mangrove_leaves'), trunk, size: [limit, 0, 2],
  place: upwards(steps), radius: () => 3, offset: () => 0, foliageH: () => 2, foliage: spreadLeaves70, ignoreVines: true, through: /^(mud|muddy_mangrove_roots|mangrove_roots|mangrove_leaves|mangrove_log|mangrove_propagule|moss_carpet|vine)$/, roots, deco: [mangroveDeco] });
TREES.mangrove = mangrove([2, 1, 4], [1, 4], [1, 3], 2); TREES.tall_mangrove = mangrove([4, 1, 9], [1, 6], [3, 7], 3);
TREES.azalea = { log: 'oak_log', leaves: () => leavesOf(rnd4() ? 'flowering_azalea_leaves' : 'azalea_leaves')(), trunk: [4, 2, 0], size: [1, 0, 1], place: bending, radius: () => 3, offset: () => 0, foliageH: () => 2, foliage: spreadLeaves, soil: 'minecraft:rooted_dirt' };
let rnd4 = () => false; // азалия: цветущая листва 1 из 4 (WeightedStateProvider) — жребий от того же rnd, что и у дерева

/** TreeGrower: какое дерево вырастет из саженца — [обычное, шанс улья с цветами рядом]; большое из 4 саженцев — MEGA */
function pick(sapling: string, rnd: () => number): [string, number] | null {
  switch (sapling) {
    case 'oak_sapling': return [rnd() < .9 ? 'oak' : 'fancy_oak', .05];
    case 'birch_sapling': return ['birch', .05];
    case 'spruce_sapling': return ['spruce', 0];
    case 'jungle_sapling': return ['jungle', 0];
    case 'acacia_sapling': return ['acacia', 0];
    case 'cherry_sapling': return ['cherry', .05];
    case 'poplar_sapling': return [['red', 'orange', 'yellow'][Math.floor(rnd() * 3)] + '_poplar', 0];
    case 'azalea': case 'flowering_azalea': return ['azalea', 0];
    case 'mangrove_propagule': return [rnd() < .15 ? 'mangrove' : 'tall_mangrove', 0];
  }
  return null;
}
const MEGA: Record<string, (rnd: () => number) => string> = { spruce_sapling: r => r() < .5 ? 'mega_spruce' : 'mega_pine', jungle_sapling: () => 'mega_jungle', dark_oak_sapling: () => 'dark_oak', pale_oak_sapling: () => 'pale_oak' };
export const SAPLINGS = /^((oak|birch|spruce|jungle|acacia|cherry|poplar|dark_oak|pale_oak)_sapling|mangrove_propagule)$/;

/** вырастить дерево из саженца (или азалии) в (x,y,z): что поставить (клетка → состояние, '' — пусто); null — не выросло */
export function growTree(get: Get, rnd: () => number, x: number, y: number, z: number, top = 4000): Map<string, string> | null {
  const sap = nameOf(get(x, y, z));
  if (MEGA[sap]) { // TreeGrower.findTwoByTwoSaplingPos: квадрат 2×2 из таких же саженцев, где этот — любой угол
    const name = MEGA[sap](rnd);
    for (let dx = 0; dx >= -1; dx--) for (let dz = 0; dz >= -1; dz--) {
      const sq: V[] = [[x + dx, y, z + dz], [x + dx + 1, y, z + dz], [x + dx, y, z + dz + 1], [x + dx + 1, y, z + dz + 1]];
      if (sq.every(p => nameOf(get(p[0], p[1], p[2])) === sap)) return place(get, rnd, TREES[name], [x + dx, y, z + dz], sq, 0, false, top);
    }
  }
  const pk = pick(sap, rnd); if (!pk) return null;
  let flowers = false; // TreeGrower.hasFlowers: цветы в 5×3×5 вокруг
  for (let a = -2; a <= 2 && !flowers; a++) for (let b = -1; b <= 1 && !flowers; b++) for (let c = -2; c <= 2 && !flowers; c++) flowers = FLOWERS.test(nameOf(get(x + a, y + b, z + c)));
  return place(get, rnd, TREES[pk[0]], [x, y, z], [[x, y, z]], pk[1], flowers, top, pk[0]);
}
function place(get: Get, rnd: () => number, tree: Tree, o: V, saplings: V[], bees: number, flowers: boolean, top: number, kind = ''): Map<string, string> | null {
  const t = new Grow(get, rnd, tree); rnd4 = () => rnd() < .25;
  for (const p of saplings) t.put(p, ''); // саженцы убраны (removeSapling)
  const h = tree.trunk[0] + t.int(tree.trunk[1] + 1) + t.int(tree.trunk[2] + 1), fh = tree.foliageH(t, h), r = tree.radius(t, h - fh);
  const trunk: V = tree.roots ? [o[0], o[1] + t.uni(tree.roots[0], tree.roots[1]), o[2]] : o, [x, y, z] = trunk; // RootPlacer.getTrunkOrigin
  if (y + h + 1 > top) return null;
  // getMaxFreeTreeHeight: место над саженцем (FeatureSize — ширина проверки по высоте)
  let clipped = h;
  for (let yy = 0; yy <= h + 1 && clipped === h; yy++) { const s = tree.sizeAt ? tree.sizeAt(h, yy) : yy < tree.size[0] ? tree.size[1] : tree.size[2];
    for (let a = -s; a <= s && clipped === h; a++) for (let c = -s; c <= s && clipped === h; c++) { const p: V = [x + a, y + yy, z + c]; if (!t.free(p) || !tree.ignoreVines && nameOf(t.at(p)) === 'vine') clipped = yy - 2; } }
  if (clipped < h && !(tree.size[3] !== undefined && clipped >= tree.size[3])) return null;
  if (tree.roots && !mangroveRoots(t, o, trunk)) return null;
  for (const a of tree.place(t, clipped, trunk)) tree.foliage(t, a, fh, r, tree.offset(t)); // смещение — заново для каждой кроны (FoliagePlacer.createFoliage)
  if (!t.logs.length && !t.leaves.size) return null;
  for (const d of tree.deco || []) d(t);
  if (flowers && bees && rnd() < bees) beehive(t);
  if (/_poplar$/.test(kind) && rnd() < .4) shelf(t);
  distances(t);
  return t.set;
}
/** BeehiveDecorator: пчелиное гнездо у ствола под кроной (лицом на юг); пчёл пока нет */
function beehive(t: Grow) {
  const leaves = [...t.leaves.values()].sort((a, b) => a[1] - b[1]), logs = [...t.logs].sort((a, b) => a[1] - b[1]); // Context: по высоте
  const hy = leaves.length ? Math.max(leaves[0][1] - 1, logs[0][1] + 1) : Math.min(logs[0][1] + 1 + t.int(3), logs[logs.length - 1][1]);
  const spots: V[] = []; for (const p of logs) if (p[1] === hy) for (const d of H4) if (d[0] !== 'north') spots.push([p[0] + d[1], p[1], p[2] + d[2]]);
  for (let i = spots.length - 1; i > 0; i--) { const j = t.int(i + 1); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  const ok = spots.find(p => !t.at(p) && !t.at([p[0], p[1], p[2] + 1])); if (ok) t.put(ok, 'minecraft:bee_nest[facing=south,honey_level=0]');
}
/** ShelfMushroomDecorator (тополь): грибы-полки на стволе в 1–4 блоках от земли */
function shelf(t: Grow) {
  const d1 = t.int(4), dirs = [H4[d1], H4[(d1 + 1) % 4]], base = t.logs[0][1];
  for (const p of t.logs) { const dy = p[1] - base; if (dy < 1 || dy > 4) continue;
    for (const d of dirs) { if (t.rnd() > .25) continue; const q: V = [p[0] + d[1], p[1], p[2] + d[2]];
      if ((!t.at(q) || REPL.test(nameOf(t.at(q)))) && nameOf(t.at([q[0], q[1] - 1, q[2]])) !== 'shelf_mushroom') { t.put(q, `minecraft:shelf_mushroom[age=${t.int(2)},facing=${d[0]}]`); break; } } }
}
/** TreeFeature.updateLeaves: расстояние листвы до ствола (1–7) — чтобы листва потом опадала правильно */
function distances(t: Grow) {
  let front = t.logs.map(p => p.join(',')); const seen = new Set(front);
  for (let d = 1; d < 7 && front.length; d++) {
    const next: string[] = [];
    for (const k of front) { const [x, y, z] = k.split(',').map(Number);
      for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const q = `${x + a},${y + b},${z + c}`; if (seen.has(q) || !t.leaves.has(q)) continue; seen.add(q);
        t.set.set(q, t.set.get(q)!.replace(/distance=\d/, 'distance=' + d)); next.push(q); } }
    front = next;
  }
}
