// Руды и породы (OreFeature): цепочка шаров вдоль наклонного отрезка; шары, спрятанные в соседних, выбрасываются. Камень становится рудой,
// сланец — сланцевой рудой, туф — по высоте. Часть руд у воздуха пропадает.
import { msin } from '../mth.ts';
import type { GameRandom } from '../random.ts';
import { parse } from '../world/blocks.ts';
import { state } from '../structure/site.ts';
import type { Palette, Region } from './chunk.ts';
import { vein, type Kind } from './decorFast.ts';

const f = Math.fround, PI = f(Math.PI), bare = (s: string) => s.replace('minecraft:', '').replace(/\[.*/, '');
/** состояние из файла игры — со всеми свойствами */
export const full = (s: any) => { const { name, props } = typeof s === 'string' ? parse(s) : { name: s.Name, props: s.Properties }; return state(name, props); };
/** что заменять: правило файла игры (RuleTest) */
export type Rule = { predicate_type: string, block?: string, tag?: string, rule?: Rule, rules?: Rule[], min_inclusive?: number, max_inclusive?: number };
/** 0 — нет, 1 — да, 2 — зависит от высоты */
function tri(r: Rule, name: string, tags: Record<string, Set<string>>): 0 | 1 | 2 {
  switch (bare(r.predicate_type)) {
    case 'block_match': return bare(r.block!) === name ? 1 : 0;
    case 'tag_match': { const t = tags[bare(r.tag!)]; if (!t) throw new Error('нет тега ' + r.tag); return t.has(name) ? 1 : 0; }
    case 'height_match': return 2;
    case 'not': { const v = tri(r.rule!, name, tags); return v === 2 ? 2 : v ? 0 : 1; }
    case 'all_of': { const l = r.rules!.map(q => tri(q, name, tags)); return l.includes(0) ? 0 : l.includes(2) ? 2 : 1; }
    case 'any_of': { const l = r.rules!.map(q => tri(q, name, tags)); return l.includes(1) ? 1 : l.includes(2) ? 2 : 0; }
  }
  throw new Error('правило ' + r.predicate_type);
}
function fits(r: Rule, name: string, y: number, tags: Record<string, Set<string>>): boolean {
  switch (bare(r.predicate_type)) {
    case 'height_match': return y >= r.min_inclusive! && y <= r.max_inclusive!;
    case 'not': return !fits(r.rule!, name, y, tags); case 'all_of': return r.rules!.every(q => fits(q, name, y, tags)); case 'any_of': return r.rules!.some(q => fits(q, name, y, tags));
  }
  return tri(r, name, tags) === 1;
}

/** черновики клубка — одни на все: их тысячи на чанк, и новые массивы на каждый были самым большим мусором при создании земли */
const X = new Float64Array(256), Y = new Float64Array(256), Z = new Float64Array(256), R = new Float64Array(256); let seen = new Uint8Array(4096);
/** шары клубка вдоль отрезка; тот, что целиком внутри другого, — радиус −1. Отдельно от мира: движок не сбрасывает быстрый код, когда рядом встретился новый вид блока */
function balls(n: number, rnd: GameRandom, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  for (let i = 0; i < n; i++) { const t = f(i / n); X[i] = x0 + t * (x1 - x0); Y[i] = y0 + t * (y1 - y0); Z[i] = z0 + t * (z1 - z0); const s = rnd.double() * n / 16; R[i] = (f(msin(f(PI * t)) + 1) * s + 1) / 2; }
  for (let i = 0; i < n - 1; i++) if (R[i] > 0) for (let j = i + 1; j < n; j++) if (R[j] > 0) { const dx = X[i] - X[j], dy = Y[i] - Y[j], dz = Z[i] - Z[j], dr = R[i] - R[j]; if (dr * dr > dx * dx + dy * dy + dz * dz) { if (dr > 0) R[j] = -1; else R[i] = -1; } }
}
export class Ore {
  readonly size: number; protected lose: number; protected targets: { state: string, rule: Rule }[]; protected tags: Record<string, Set<string>>;
  /** номер состояния → ответ каждой замены (палитра одна на мир) */
  private known: (0 | 1 | 2)[][] = []; private pal: Palette | null = null; private out: number[] = [];
  /** o — файл игры worldgen/feature/ore_*.json */
  constructor(o: any, tags: Record<string, Set<string>>) { this.size = o.size; this.lose = f(o.discard_chance_on_air_exposure); this.targets = o.targets.map((t: any) => ({ state: full(t.state), rule: t.target })); this.tags = tags; this.kind.targets = this.targets.length; if (this.targets.length > 4) throw new Error('замен больше четырёх'); }

  /** та же руда для модуля на Rust */
  private kind: Kind = { targets: 0, pal: null, turn: -1, slot: 0, seen: 0, ask: id => this.targets.reduce((v, t, i) => v | tri(t.rule, bare(this.kind.pal!.list[id]), this.tags) << i * 2, 0), high: (t, id, y) => fits(this.targets[t].rule, bare(this.kind.pal!.list[id]), y, this.tags), out: () => this.targets.map(t => this.kind.pal!.id(t.state)) };

  place(w: Region, rnd: GameRandom, ox: number, oy: number, oz: number): boolean {
    const n = this.size, dir = f(rnd.float() * PI), far = n / 8, big = Math.ceil(f((n / 16 * 2 + 1) / 2)), sin = Math.sin(dir) * far, cos = Math.cos(dir) * far, x0 = ox + sin, x1 = ox - sin, z0 = oz + cos, z1 = oz - cos, y0 = oy + rnd.int(3) - 2, y1 = oy + rnd.int(3) - 2;
    const reach = Math.ceil(far) + big, xs = ox - reach, ys = oy - 2 - big, zs = oz - reach, sx = 2 * reach, sy = 2 * (2 + big);
    for (let x = xs; x <= xs + sx; x++) for (let z = zs; z <= zs + sx; z++) if (ys <= w.top('OCEAN_FLOOR_WG', x, z)) return this.fill(w, rnd, x0, x1, y0, y1, z0, z1, xs, ys, zs, sx, sy);
    return false; // весь шар выше земли
  }
  private fill(w: Region, rnd: GameRandom, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, xs: number, ys: number, zs: number, sx: number, sy: number) {
    const n = this.size, quick = vein(this.kind, w, rnd, n, this.lose, x0, x1, y0, y1, z0, z1, xs, ys, zs, sx, sy); if (quick !== null) return quick;
    balls(n, rnd, x0, x1, y0, y1, z0, z1);
    const c0 = w.chunk(w.cx * 16, w.cz * 16)!, pal = c0.pal, min = c0.min, top = min + c0.height; if (this.pal !== pal) { this.pal = pal; this.known = []; this.out = this.targets.map(t => pal.id(t.state)); }
    // номер клетки — ровно по формуле игры: на дальнем краю клетки делят один номер, и вторая из них пропускается
    const size = (sx + 2) * (sy + 2) * (sx + 2); if (seen.length < size) seen = new Uint8Array(size); else seen.fill(0, 0, size); let any = false;
    for (let i = 0; i < n; i++) { const r = R[i]; if (r < 0) continue; const xx = X[i], yy = Y[i], zz = Z[i];
      const ax = Math.max(Math.floor(xx - r), xs), ay = Math.max(Math.floor(yy - r), ys), az = Math.max(Math.floor(zz - r), zs), bx = Math.max(Math.floor(xx + r), ax), by = Math.max(Math.floor(yy + r), ay), bz = Math.max(Math.floor(zz + r), az);
      for (let x = ax; x <= bx; x++) { const dx = (x + .5 - xx) / r, qx = dx * dx; if (!(qx < 1)) continue;
        for (let y = ay; y <= by; y++) { const dy = (y + .5 - yy) / r, qy = qx + dy * dy; if (!(qy < 1)) continue;
          for (let z = az; z <= bz; z++) { const dz = (z + .5 - zz) / r; if (!(qy + dz * dz < 1) || y < min || y >= top) continue;
            const k = x - xs + (y - ys) * sx + (z - zs) * sx * sy; if (seen[k]) continue; seen[k] = 1;
            const c = w.chunk(x, z); if (!c) continue; const at = c.index(x, y, z), id = c.ids[at]; if (id < 2) continue;
            const can = this.known[id] ??= this.targets.map(t => tri(t.rule, bare(pal.list[id]), this.tags));
            for (let t = 0; t < can.length; t++) { if (!can[t] || can[t] === 2 && !fits(this.targets[t].rule, bare(pal.list[id]), y, this.tags)) continue;
              if (this.lose > 0 && (this.lose >= 1 || rnd.float() < this.lose) && this.airy(w, x, y, z)) continue; // у воздуха — пропала
              c.put(at, this.out[t]); any = true; break; } } } } }
    return any; // ponytail: живые карты высот руда не меняет — камень на камень
  }
  protected airy(w: Region, x: number, y: number, z: number) { const a = (x: number, y: number, z: number) => { const c = w.chunk(x, z); return !c || c.idAt(x, y, z) < 2; }; return a(x, y - 1, z) || a(x, y + 1, z) || a(x, y, z - 1) || a(x, y, z + 1) || a(x - 1, y, z) || a(x + 1, y, z); }
}
/** ScatteredOreFeature: древние обломки — поодиночке, у воздуха не бывает */
export class Crumbs extends Ore {
  override place(w: Region, r: GameRandom, ox: number, oy: number, oz: number) {
    for (let i = 0, n = r.int(this.size + 1); i < n; i++) { const d = Math.min(i, 7), one = () => Math.round(f(f(r.float() - r.float()) * d)), x = ox + one(), y = oy + one(), z = oz + one(), was = w.name(x, y, z);
      for (const t of this.targets) if (tri(t.rule, was, this.tags) === 1 && (this.lose <= 0 || this.lose < 1 && r.float() >= this.lose || !this.airy(w, x, y, z))) { w.set(x, y, z, t.state); break; } }
    return true;
  }
}
