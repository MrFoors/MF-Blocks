// Кораллы, айсберги, ледяные шипы, синий лёд, магма под водой и валуны — по файлам игры, бросок в бросок.
import type { GameRandom } from '../random.ts';
import { state } from '../structure/site.ts';
import type { Region } from './chunk.ts';
import type { Feature } from './features.ts';
import { block, name, test, type Tags, type Test } from './blocks.ts';
import { column } from './caves.ts';
import { ALL, FLAT, back, full, go, right, shuffled, up, type V } from './trees.ts';

const f = Math.fround, UP = ALL[1], SEA = 63, WATER = 'minecraft:water[level=0]';
/** CoralClawFeature: коралл-«клешня» */
export class Claw implements Feature {
  private one: Feature; constructor(one: Feature) { this.one = one; }
  place(w: Region, r: GameRandom, ...o: V) {
    const put = (p: V) => this.one.place(w, r, ...p); if (!put(o)) return false; const d = FLAT[r.int(4)], n = r.int(2) + 2;
    for (const b of shuffled([d, right(d), back(right(d))], r).slice(0, n)) { const side = r.int(2) + 1; let p = go(o, b), e = d, len; if (b === d) len = r.int(3) + 2; else { p = up(p); e = [b, UP][r.int(2)]; len = r.int(3) + 3; }
      for (let i = 0; i < side && put(p); i++) p = go(p, e); p = up(go(p, e, -1)); for (let i = 0; i < len; i++) { p = go(p, d); if (!put(p)) break; if (r.float() < .25) p = up(p); } }
    return true;
  }
}
/** CoralTreeFeature: коралл-«дерево» */
export class Branches implements Feature {
  private one: Feature; constructor(one: Feature) { this.one = one; }
  place(w: Region, r: GameRandom, ...p: V) {
    const put = (p: V) => this.one.place(w, r, ...p); for (let n = r.int(3) + 1; n > 0; n--) { if (!put(p)) return true; p = up(p); } const n = r.int(3) + 2;
    for (const d of shuffled(FLAT, r).slice(0, n)) { let q = go(p, d), run = 0; const h = r.int(5) + 2; for (let i = 0; i < h && put(q); i++) { run++; q = up(q); if (i === 0 || run >= 2 && r.float() < .25) { q = go(q, d); run = 0; } } } return true;
  }
}
/** BlockBlobFeature: мшистый валун */
export class Blob implements Feature {
  private s: string; private on: Test; constructor(o: any, tags: Tags) { this.s = block(o.state); this.on = test(o.can_place_on, tags); }
  place(w: Region, r: GameRandom, ...o: V) {
    const min = w.chunk(o[0], o[2])!.min + 3; while (o[1] > min && !this.on(w, ...up(o, -1))) o = up(o, -1); if (o[1] <= min) return false;
    for (let i = 0; i < 3; i++) { const a = r.int(2), b = r.int(2), c = r.int(2), t = f(f((a + b + c) * f(.333)) + .5), far = f(t * t); for (let z = -c; z <= c; z++) for (let y = -b; y <= b; y++) for (let x = -a; x <= a; x++) if (x * x + y * y + z * z <= far) w.set(o[0] + x, o[1] + y, o[2] + z, this.s); const x = o[0] - 1 + r.int(2), y = o[1] - r.int(2); o = [x, y, o[2] - 1 + r.int(2)]; } return true;
  }
}
/** SpikeFeature: ледяной шип */
export class IceSpike implements Feature {
  private s: string; private on: Test; private over: Test; constructor(o: any, tags: Tags) { this.s = block(o.state); this.on = test(o.can_place_on, tags); this.over = test(o.can_replace, tags); }
  place(w: Region, r: GameRandom, ...o: V) {
    const min = w.chunk(o[0], o[2])!.min; while (!w.get(...o) && o[1] > min + 2) o = up(o, -1); if (!this.on(w, ...o)) return false; o = up(o, r.int(4)); const h = r.int(4) + 7, n = (h >> 2) + r.int(2); if (n > 1 && r.int(60) === 0) o = up(o, 10 + r.int(30));
    const put = (x: number, y: number, z: number) => { const p: V = [o[0] + x, o[1] + y, o[2] + z]; if (!w.get(...p) || this.over(w, ...p)) w.set(...p, this.s); };
    for (let y = 0; y < h; y++) { const k = f(f(1 - f(y / h)) * n), m = Math.ceil(k); for (let x = -m; x <= m; x++) for (let z = -m; z <= m; z++) { const a = Math.abs(x) - .25, b = Math.abs(z) - .25; if ((x || z) && a * a + b * b > f(k * k) || (Math.abs(x) === m || Math.abs(z) === m) && r.float() > .75) continue; put(x, y, z); if (y && m > 1) put(x, -y, z); } }
    const q = Math.max(0, Math.min(1, n - 1)); for (let x = -q; x <= q; x++) for (let z = -q; z <= q; z++) { let y = o[1] - 1, run = x && z ? r.int(5) : 50; while (y > 50) { const p: V = [o[0] + x, y, o[2] + z], s = w.get(...p); if (s && !this.over(w, ...p) && s !== this.s) break; w.set(...p, this.s); y--; if (--run <= 0) { y -= r.int(5) + 1; run = r.int(5); } } } return true;
  }
}
/** BlueIceFeature: синий лёд, где под водой есть плотный */
export class BlueIce implements Feature {
  place(w: Region, r: GameRandom, ...o: V) {
    const is = (p: V, n: string) => name(w, ...p) === n; if (o[1] > SEA - 1 || !is(o, 'water') && !is(up(o, -1), 'water') || !ALL.some(d => d[0] !== 'down' && is(go(o, d), 'packed_ice'))) return false; const s = 'minecraft:blue_ice'; w.set(...o, s);
    for (let i = 0; i < 200; i++) { const y = r.int(5) - r.int(6), n = 3 + (y < 2 ? Math.trunc(y / 2) : 0); if (n < 1) continue; const x = r.int(n) - r.int(n), p: V = [o[0] + x, o[1] + y, o[2] + r.int(n) - r.int(n)]; if ((!w.get(...p) || /^(water|packed_ice|ice)$/.test(name(w, ...p))) && ALL.some(d => is(go(p, d), 'blue_ice'))) w.set(...p, s); } return true;
  }
}
/** UnderwaterMagmaFeature: магма в полу под водой, со всех сторон закрытая */
export class Magma implements Feature {
  private o: any; constructor(o: any) { this.o = o; }
  place(w: Region, r: GameRandom, X: number, Y: number, Z: number) {
    const water = (w: Region, p: V) => name(w, ...p) === 'water', y = column(w, [X, Y, Z], this.o.floor_search_range, p => !water(w, p), water)?.floor; if (y === undefined) return false; const n = this.o.placement_radius_around_floor, c = f(this.o.placement_probability_per_valid_position); let any = false;
    for (let k = -n; k <= n; k++) for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { if (!(r.float() < c)) continue; const p: V = [X + i, y + j, Z + k], s = w.get(...p); if (s && !water(w, p) && full(w.get(...up(p, -1))) && FLAT.every(d => full(w.get(...go(p, d))))) { w.set(...p, 'minecraft:magma_block'); any = true; } } return any;
  }
}
/** IcebergFeature: круглый или вытянутый айсберг, иногда с вырезом */
export class Iceberg implements Feature {
  private s: string; constructor(o: any) { this.s = block(o.state); }
  place(w: Region, r: GameRandom, X: number, _y: number, Z: number) {
    const snow = r.double() > .7, angle = r.double() * 2 * Math.PI, A = 11 - r.int(5), C = 3 + r.int(3), oval = r.double() > .7; let h = oval ? r.int(6) + 6 : r.int(15) + 3; if (!oval && r.double() > .9) h += r.int(19) + 7;
    const deep = Math.min(h + r.int(11), 18), wa = h + r.int(7), n = Math.min(wa - r.int(5), 11), a = oval ? A : 11, sin = Math.sin(angle), cos = Math.cos(angle), at = (x: number, y: number, z: number): V => [X + x, SEA + y, Z + z], ice = (p: V) => /^(packed_ice|snow_block|blue_ice)$/.test(name(w, ...p));
    const ellipse = (x: number, z: number, a: number, c: number, sin: number, cos: number) => ((x * cos - z * sin) / a) ** 2 + ((x * sin + z * cos) / c) ** 2 - 1;
    const round = (y: number, h: number) => { const k = f(3.5 - r.float()); let s = f(f(1 - f(f(y * y) / f(h * k))) * n); if (h > 15 + r.int(5)) { const q = y < 3 + r.int(6) ? Math.trunc(y / 2) : y; s = f(f(1 - f(q / f(f(h * k) * f(.4)))) * n); } return Math.ceil(f(s / 2)) + 0; }, steep = (y: number, h: number) => { const k = f(1 + f(r.float() / 2)); return Math.ceil(f(f(f(1 - f(y / f(h * k))) * n) / 2)) + 0; }; // + 0: у JS бывает −0, а делим на радиус
    const cell = (h: number, x: number, y: number, z: number, m: number, a: number) => { const c = y > 0 && h - y <= 3 ? C - (4 - h + y) : C, d = oval ? ellipse(x, z, a, c, sin, cos) : f(f(10 * Math.max(f(.2), Math.min(f(.8), r.float()))) / m) + x * x + z * z - m * m; if (!(d < 0)) return;
      if (d > (oval ? -.5 : -6 - r.int(3)) && r.double() > .9) return; const p = at(x, y, z), was = w.get(...p), q = name(w, ...p); if (was && !/^(snow_block|ice|water)$/.test(q)) return; const any = !oval || r.double() > .05, left = h - y; w.set(...p, snow && q !== 'water' && left <= r.int(Math.max(1, Math.trunc(h / (oval ? 3 : 2)))) + h * .6 && any ? 'minecraft:snow_block' : this.s); };
    for (let x = -a; x < a; x++) for (let z = -a; z < a; z++) for (let y = 0; y < h; y++) { const m = oval ? Math.ceil(f(f(f(1 - f(f(y * y) / h)) * n) / 2)) : round(y, h); if (oval || x < m) cell(h, x, y, z, m, a); }
    { const a = oval ? A : Math.trunc(n / 2); for (let x = -a; x <= a; x++) for (let z = -a; z <= a; z++) for (let y = 0; y <= h; y++) { const p = at(x, y, z), i = ice(p); if (!i && name(w, ...p) !== 'snow') continue; if (!w.get(...up(p, -1))) { w.set(...p, null); w.set(...up(p), null); } else if (i && FLAT.filter(d => !ice(go(p, d))).length >= 3) w.set(...p, null); } }
    for (let x = -a; x < a; x++) for (let z = -a; z < a; z++) for (let y = -1; y > -deep; y--) { const b = oval ? Math.ceil(f(a * f(1 - f(f(y * y) / f(deep * 8))))) : a, m = steep(-y, deep); if (x < m) cell(deep, x, y, z, m, b); }
    if (oval ? r.double() > .1 : r.double() > .7) this.cut(w, r, h, n, oval, A, C, angle, { at, ice, ellipse, round, steep }); return true;
  }
  private cut(w: Region, r: GameRandom, h: number, n: number, oval: boolean, A: number, C: number, turn: number, k: { at: (x: number, y: number, z: number) => V, ice: (p: V) => boolean, ellipse: (x: number, z: number, a: number, c: number, sin: number, cos: number) => number, round: (y: number, h: number) => number, steep: (y: number, h: number) => number }) {
    const half = Math.trunc(n / 2), sx = r.bool() ? -1 : 1, sz = r.bool() ? -1 : 1, off = () => { const v = r.int(Math.max(half - 2, 1)); return r.bool() ? half + 1 - r.int(Math.max(n - half - 1, 1)) : v; }; let a = off(), b = off(); if (oval) a = b = r.int(Math.max(A - 5, 1));
    const x0 = sx * a, z0 = sz * b, angle = oval ? turn + Math.PI / 2 : r.double() * 2 * Math.PI, sin = Math.sin(angle), cos = Math.cos(angle);
    const carve = (m: number, y: number) => { const a = m + 1 + Math.trunc(A / 3), c = Math.min(m - 3, 3) + Math.trunc(C / 2) - 1; for (let x = -a; x < a; x++) for (let z = -a; z < a; z++) { if (!(k.ellipse(x - x0, z - z0, a, c, sin, cos) < 0)) continue; const p = k.at(x, y, z); if (!k.ice(p)) continue; if (y < 0) w.set(...p, WATER); else { w.set(...p, null); if (name(w, ...up(p)) === 'snow') w.set(...up(p), null); } } };
    for (let y = 0; y < h - 3; y++) carve(k.round(y, h), y); for (let y = -1; y > -h + r.int(5); y--) carve(k.steep(-y, h), y);
  }
}
