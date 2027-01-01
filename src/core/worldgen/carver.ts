// Туннели и каньоны (CaveWorldCarver, CanyonWorldCarver): каждый чанк в 8 вокруг может начать свои ходы, все вместе они дают одну карту вырезанного.
// Карта — не воздух: чем станет клетка (воздух, вода, лава или останется камнем), решает расчёт воды.
import { mcos, msin } from '../mth.ts';
import { GameRandom } from '../random.ts';

const f = Math.fround, PI = f(Math.PI), TURN = f(Math.PI * 2), HALF = f(Math.PI / 2), FAR = 112, bare = (s: string) => s.replace('minecraft:', '');
/** число с дробью (FloatProvider) → функция */
function frac(v: any): (r: GameRandom) => number {
  if (typeof v === 'number') { const c = f(v); return () => c; }
  switch (bare(v.type)) {
    case 'constant': { const c = f(v.value); return () => c; }
    case 'uniform': { const a = f(v.min_inclusive), d = f(f(v.max_exclusive) - a); return r => f(f(r.float() * d) + a); }
    case 'trapezoid': { const a = f(v.min), d = f(f(v.max) - a), s = f(f(d - f(v.plateau)) / 2), e = f(d - s); return r => { const x = f(a + f(r.float() * e)); return f(x + f(r.float() * s)); }; }
  }
  throw new Error('число ' + v.type);
}
function whole(v: any): (r: GameRandom) => number {
  if (typeof v === 'number') return () => v; const a = v.min_inclusive, n = v.max_inclusive - a + 1;
  switch (bare(v.type)) { case 'uniform': return r => a + r.int(n); case 'very_biased_to_bottom': return r => a + r.int(r.int(r.int(n) + 1) + 1); }
  throw new Error('число ' + v.type);
}

/** карта вырезанного: клетки в порядке Chunk.ids, 1 — вырезать */
export class Mask {
  readonly cx: number; readonly cz: number; readonly min: number; readonly height: number; readonly cells: Uint8Array; count = 0;
  constructor(cx: number, cz: number, min = -64, height = 384) { this.cx = cx; this.cz = cz; this.min = min; this.height = height; this.cells = new Uint8Array(height << 8); }
  has(x: number, y: number, z: number) { return this.cells[(y - this.min) << 8 | (z & 15) << 4 | x & 15] === 1; }
}
/** r2 — квадрат по сторонам, yd — по высоте, в долях радиуса; i — слой от дна */
type Skip = ((r2: number, yd: number, i: number) => boolean) & { /** обычный ход: пол; режется сплошной отрезок столбика, без пропусков */ bed?: number };
const round = (floor: number): Skip => Object.assign((r2: number, yd: number) => yd <= floor || r2 + yd * yd >= 1, { bed: floor });
function ellipsoid(m: Mask, x: number, y: number, z: number, h: number, v: number, skip: Skip) {
  const x0 = m.cx * 16, z0 = m.cz * 16, reach = 16 + h * 2; if (Math.abs(x - x0 - 8) > reach || Math.abs(z - z0 - 8) > reach) return;
  const ax = Math.max(Math.floor(x - h) - x0 - 1, 0), bx = Math.min(Math.floor(x + h) - x0, 15), az = Math.max(Math.floor(z - h) - z0 - 1, 0), bz = Math.min(Math.floor(z + h) - z0, 15);
  const ay = Math.max(Math.floor(y - v) - 1, m.min + 1), by = Math.min(Math.floor(y + v) + 1, m.min + m.height - 8); // нижний слой и верхние 7 — нетронуты
  const floor = skip.bed; for (let i = ax; i <= bx; i++) { const xd = (x0 + i + .5 - x) / h; for (let k = az; k <= bz; k++) { const zd = (z0 + k + .5 - z) / h, r2 = xd * xd + zd * zd; if (r2 >= 1) continue;
    const { cells } = m, at = (k << 4 | i) - (m.min << 8);
    if (floor !== undefined) { let q = Math.min(by, Math.floor(y + v * Math.sqrt(1 - r2)) + 2); // чуть выше края — дальше ровно по условию игры
      for (; q > ay; q--) { const yd = (q - .5 - y) / v; if (r2 + yd * yd < 1) break; } for (; q > ay; q--) { const yd = (q - .5 - y) / v; if (yd <= floor || r2 + yd * yd >= 1) break; if (!cells[at + (q << 8)]) { cells[at + (q << 8)] = 1; m.count++; } } continue; }
    for (let q = by; q > ay; q--) { if (skip(r2, (q - .5 - y) / v, q - m.min)) continue; if (!cells[at + (q << 8)]) { cells[at + (q << 8)] = 1; m.count++; } } } }
}
/** ход ещё может достать до чанка */
const reaches = (m: Mask, x: number, z: number, left: number, w: number) => { const dx = x - m.cx * 16 - 8, dz = z - m.cz * 16 - 8, r = f(f(w + 2) + 16); return dx * dx + dz * dz - left * left <= r * r; };
/** случайный поворот: (a − b) · c · k */
const turn = (r: GameRandom, k: number) => { const a = f(r.float() - r.float()); return f(f(a * r.float()) * k); };

/** вырезатель: chance — доля чанков, где начинаются ходы */
export interface Carver { chance: number; carve(r: GameRandom, sx: number, sz: number, m: Trail): void }
/** Ходы, начатые одним чанком, — шаг за шагом. От того, для кого считаем, они не зависят, а спрашивают их 289 чанков вокруг: прокладываем раз, вырезаем много (числа и обрывы — как в игре).
 *  Участок — ход до развилки; у ветки — чей он, и начинается она, только если тот дошёл до конца */
type Leg = { skip: Skip, from: number, w: number, /** в шагах */ a: number, b: number, /** что задевает, в блоках */ x0: number, x1: number, z0: number, z1: number };
class Trail {
  readonly min: number; readonly height: number; private legs: Leg[] = []; private p: number[] = []; private steps: Float64Array | null = null;
  constructor(min: number, height: number) { this.min = min; this.height = height; }
  leg(skip: Skip, w: number, from = -1) { const n = this.p.length / 6; return this.legs.push({ skip, from, w, a: n, b: n, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }) - 1; }
  /** шаг последнего участка; left — сколько ещё идти (Infinity — вырезать, не спрашивая, достанет ли) */
  step(x: number, y: number, z: number, h: number, v: number, left: number) { this.p.push(x, y, z, h, v, left); const l = this.legs[this.legs.length - 1]; l.b++; l.x0 = Math.min(l.x0, x - h); l.x1 = Math.max(l.x1, x + h); l.z0 = Math.min(l.z0, z - h); l.z1 = Math.max(l.z1, z + h); }
  /** дошёл ли ход до конца для этого чанка: игра бросает его, как только решит, что не достанет */
  private whole(n: number, m: Mask): boolean { if (n < 0) return true; const l = this.legs[n], p = this.steps!; if (!this.whole(l.from, m)) return false; for (let i = l.a * 6; i < l.b * 6; i += 6) if (!reaches(m, p[i], p[i + 2], p[i + 5], l.w)) return false; return true; }
  dig(m: Mask) {
    const p = this.steps ??= Float64Array.from(this.p), X = m.cx * 16, Z = m.cz * 16; if (this.p.length) this.p = [];
    for (const l of this.legs) { if (l.x1 < X - 1 || l.x0 > X + 17 || l.z1 < Z - 1 || l.z0 > Z + 17 || !this.whole(l.from, m)) continue;
      for (let i = l.a * 6; i < l.b * 6; i += 6) { if (!reaches(m, p[i], p[i + 2], p[i + 5], l.w)) break; ellipsoid(m, p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], l.skip); } }
  }
}
type Height = (r: GameRandom, m: Trail) => number;
function level(v: any): Height { const y = (a: any, m: Trail) => a.absolute ?? (a.above_bottom !== undefined ? m.min + a.above_bottom : m.min + m.height - 1 - a.below_top); if (bare(v.type) !== 'uniform') throw new Error('высота ' + v.type); return (r, m) => { const a = y(v.min_inclusive, m), b = y(v.max_inclusive, m); return a > b ? a : a + r.int(b - a + 1); }; }

function cave(o: any): Carver {
  const height = level(o.y), count = whole(o.count), wide = frac(o.horizontal_radius_multiplier), tall = frac(o.vertical_radius_multiplier), first = frac(o.start_vertical_radius_multiplier ?? 1), bed = frac(o.floor_level), room = frac(o.room_vertical_radius_multiplier), width = frac(o.thickness);
  const tunnel = (m: Trail, from: number, seed: bigint, x: number, y: number, z: number, hm: number, vm: number, w: number, yaw: number, pitch: number, step: number, end: number, ys: number, skip: Skip): void => {
    const r = new GameRandom(seed), split = r.int(end >> 1) + (end >> 2), steep = f(r.int(6) === 0 ? .92 : .7); let dyaw = 0, dpitch = 0; const me = m.leg(skip, w, from);
    for (let i = step; i < end; i++) {
      const h = 1.5 + f(msin(f(f(PI * i) / end)) * w), c = mcos(pitch); x += f(mcos(yaw) * c); y += msin(pitch); z += f(msin(yaw) * c);
      pitch = f(f(pitch * steep) + f(dpitch * f(.1))); yaw = f(yaw + f(dyaw * f(.1))); dpitch = f(f(dpitch * f(.9)) + turn(r, 2)); dyaw = f(f(dyaw * .75) + turn(r, 4));
      if (i === split && w > 1) { for (const side of [-HALF, HALF]) { const s = r.long(), t = f(f(r.float() * .5) + .5); tunnel(m, me, s, x, y, z, hm, vm, t, f(yaw + side), f(pitch / 3), i, end, 1, skip); } return; }
      if (r.int(4) === 0) continue; m.step(x, y, z, h * hm, h * ys * vm, end - i);
    }
  };
  return { chance: f(o.probability), carve(r, sx, sz, m) {
    for (let n = count(r); n > 0; n--) {
      const x = sx * 16 + r.int(16), y = height(r, m), z = sz * 16 + r.int(16), hm = wide(r), vm = tall(r), ys = first(r), floor = bed(r), skip = round(floor); let tunnels = 1;
      if (r.int(4) === 0) { const k = room(r), h = 1.5 + f(msin(HALF) * f(1 + f(r.float() * 6))); m.leg(skip, 0); m.step(x + 1, y, z, h, h * k, Infinity); tunnels += r.int(4); }
      while (tunnels--) { const yaw = f(r.float() * TURN), pitch = f(f(r.float() - .5) / 4); let w = width(r); if (o.weird_thickness_bias && r.int(10) === 0) { const a = f(r.float() * r.float()); w = f(w * f(f(a * 3) + 1)); } const end = FAR - r.int(FAR >> 2); tunnel(m, -1, r.long(), x, y, z, hm, vm, w, yaw, pitch, 0, end, ys, skip); }
    }
  } };
}
function canyon(o: any): Carver {
  const s = o.shape, height = level(o.y), tilt = frac(o.vertical_rotation), scale = frac(s.y_scale), width = frac(s.thickness), long = frac(s.distance_factor), wide = frac(s.horizontal_radius_factor), base = f(s.vertical_radius_default_factor), mid = f(s.vertical_radius_center_factor);
  return { chance: f(o.probability), carve(r, sx, sz, m) {
    let x = sx * 16 + r.int(16), y = height(r, m), z = sz * 16 + r.int(16), yaw = f(r.float() * TURN), pitch = tilt(r), dyaw = 0, dpitch = 0; const ys = scale(r), w = width(r), end = Math.trunc(f(FAR * long(r))); r = new GameRandom(r.long());
    const ledge = new Float32Array(m.height); for (let i = 0, k = 1; i < m.height; i++) { if (i === 0 || r.int(s.width_smoothness) === 0) { const a = r.float(); k = f(1 + f(a * r.float())); } ledge[i] = f(k * k); } // уступы стен
    const skip: Skip = (r2, yd, i) => r2 * ledge[i - 1] + yd * yd / 6 >= 1; m.leg(skip, w);
    for (let i = 0; i < end; i++) {
      let h = 1.5 + f(msin(f(f(i * PI) / end)) * w), v = h * ys; h *= wide(r); const k = f(1 - f(Math.abs(f(.5 - f(i / end))) * 2)), q = f(base + f(mid * k)); v = q * v * f(f(r.float() * .25) + .75);
      const c = mcos(pitch); x += f(mcos(yaw) * c); y += msin(pitch); z += f(msin(yaw) * c); pitch = f(f(pitch * f(.7)) + f(dpitch * f(.05))); yaw = f(yaw + f(dyaw * f(.05))); dpitch = f(f(dpitch * f(.8)) + turn(r, 2)); dyaw = f(f(dyaw * .5) + turn(r, 4));
      if (r.int(4) === 0) continue; m.step(x, y, z, h, v, end - i);
    }
  } };
}
const KINDS: Record<string, (o: any) => Carver> = { cave, canyon };

/** ходы мира: списки — по биомам, номер в списке прибавляется к числу мира */
export class Carvers {
  private byBiome: Map<string, Carver[]>; constructor(byBiome: Map<string, Carver[]>) { this.byBiome = byBiome; }
  /** ходы у всех биомов измерения одни: первый — за всех */ same = () => this.byBiome.keys().next().value!;
  /** get — прочитать файл данных игры */
  static async load(biomes: string[], get: (path: string) => Promise<any>) {
    const made = new Map<string, Promise<Carver>>(), one = (n: string) => { let c = made.get(n); if (!c) made.set(n, c = get(`worldgen/carver/${n}.json`).then(o => KINDS[bare(o.type)](o))); return c; };
    return new Carvers(new Map(await Promise.all(biomes.map(async b => { const l = (await get(`worldgen/biome/${b}.json`)).carvers ?? []; return [b, await Promise.all([l].flat().map((n: string) => one(bare(n))))] as const; }))));
  }
  /** ходы по чанкам, где они начались; null — не начались. Помним последние: соседним чанкам нужны те же */ private trails = new Map<Carver, Map<number, Trail | null>>(); private world = '';
  /** карта чанка. biome — биом угла чанка на высоте 0, без размытия; only — номер одного вырезателя (для сверки) */
  mask(seed: bigint, cx: number, cz: number, biome: (cx: number, cz: number) => string, only = -1, min = -64, height = 384): Mask {
    const m = new Mask(cx, cz, min, height), r = new GameRandom(0n), keys: [bigint, bigint, bigint][] = [], key = (i: number) => { if (!keys[i]) { const s = BigInt.asIntN(64, seed + BigInt(i)); r.seed(s); keys[i] = [r.long(), r.long(), s]; } return keys[i]; };
    if (this.world !== (this.world = seed + ' ' + min + ' ' + height)) this.trails.clear();
    for (let x = cx - 8; x <= cx + 8; x++) for (let z = cz - 8; z <= cz + 8; z++) { const l = this.byBiome.get(biome(x, z)) ?? [];
      for (let i = 0; i < l.length; i++) { if (only >= 0 && i !== only) continue; let kept = this.trails.get(l[i]); if (!kept) this.trails.set(l[i], kept = new Map()); const at = ((x + 2097152) * 4194304 + z + 2097152) * 8 + i; let q = kept.get(at);
        if (q === undefined) { const [a, b, s] = key(i); r.seed(BigInt.asIntN(64, BigInt(x) * a ^ BigInt(z) * b ^ s)); q = null; if (r.float() <= l[i].chance) l[i].carve(r, x, z, q = new Trail(min, height));
          if (kept.size >= 2048) { let n = 512; for (const k of kept.keys()) { kept.delete(k); if (!--n) break; } } kept.set(at, q); }
        q?.dig(m); } }
    return m;
  }
}
