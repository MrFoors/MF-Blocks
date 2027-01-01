// Свет, как в игре (LightEngine, SkyLightEngine, BlockLightEngine): в каждой клетке два числа 0…15 — от неба и от блоков.
// Небо: столбец светлый (15) сверху до первой клетки, что гасит или закрывает свет (ChunkSkyLightSources), дальше свет расходится
// обходом в ширину и слабеет на «гасит», но не меньше чем на 1. Правка: сначала убавить всё, что держалось на прежнем свете, потом прибавить.
// Хранение — как у блоков: кусок 64×64, слой на каждую высоту, байт на клетку (небо << 4 | блоки). Целиком светлые и тёмные слои — общие.
// ponytail: слои, а не секции 16×16×16, — номер клетки в слое тот же, что у блоков; если памяти станет мало (одиночный мир) — делить слой на 16 частей
import { CH, World, ck, ckXZ, pack as cellKey } from './world.ts';
import { damp, emits, occludes } from './support.ts';
import { FLAG, info } from './game.ts';

const N = CH * CH, SKY = 4, BLOCK = 0;
const FULL = new Uint8Array(N).fill(240); export const DARK = new Uint8Array(N); // общие: перед записью — копия
type LC = { x: number, z: number, L: Uint8Array[], low: Int16Array, nb: (LC | null)[] }; // low — нижняя светлая клетка столбца; nb — соседи: восток, запад, юг, север
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // по порядку nb
const DIRS = ['east', 'west', 'south', 'north', 'up', 'down'];
const NONE = new Uint16Array(N);

/** очередь обхода: кусок и клетка (y << 12 | z << 6 | x). Место под неё одно на все обходы (pool): приход куска кладёт сотни тысяч клеток, и новые массивы на каждый шаг стоили дороже самого счёта */
class Queue {
  c: LC[] = []; p = new Int32Array(1024); v = new Uint8Array(1024); n = 0;
  push(c: LC, p: number, v: number) { const n = this.n++; if (n === this.p.length) this.more(); this.c[n] = c; this.p[n] = p; this.v[n] = v; }
  private more() { const p = new Int32Array(this.p.length * 2), v = new Uint8Array(p.length); p.set(this.p); v.set(this.v); this.p = p; this.v = v; }
}
const pool: Queue[] = [], queue = () => pool.pop() ?? new Queue(), free = (...l: Queue[]) => { for (const q of l) { q.n = 0; q.c.length = 0; if (pool.length < 12) pool.push(q); } };

export class Light {
  chunks = new Map<number, LC>();
  private w: World; private D = new Uint8Array(0); private E = new Uint8Array(0); private S = new Uint8Array(0); private pairs = new Map<number, boolean>();
  /** копить задетое — только когда свет кому-то отдают (take) */ watch = false; private whole = false; private fresh = new Set<number>(); // fresh — куски, что посчитаны заново
  /** задетые слои с прошлого take: кусок → y → клетки 16×16 битами (z/16·4 + x/16) */
  touched = new Map<number, Map<number, number>>();
  private track = false; private min = 0; // дно мира (world.min)
  constructor(w: World) { this.w = w; }

  private tables() { // свойства состояний по номеру палитры
    const { pal } = this.w, from = this.D.length; if (from >= pal.length) return;
    const g = (o: Uint8Array) => { const n = new Uint8Array(pal.length); n.set(o); return n; };
    this.D = g(this.D); this.E = g(this.E); this.S = g(this.S);
    for (let i = from; i < pal.length; i++) { const s = pal[i], f = s ? info(s)?.flags ?? 0 : 0; this.D[i] = damp(s); this.E[i] = emits(s); this.S[i] = f & FLAG.occlude && f & FLAG.lightShape ? 1 : 0; }
  }
  /** свет из a в b по направлению d закрыт формой (плиты, ступеньки) */
  private shut(a: number, b: number, d: number) {
    if (!this.S[a] && !this.S[b]) return false;
    const k = (a * 65536 + b) * 6 + d; let r = this.pairs.get(k); if (r === undefined) this.pairs.set(k, r = occludes(this.w.pal[a], this.w.pal[b], DIRS[d])); return r;
  }
  private chunk(x: number, z: number) {
    const k = ck(x, z); let c = this.chunks.get(k); if (c) return c;
    this.chunks.set(k, c = { x, z, L: [], low: new Int16Array(N), nb: [null, null, null, null] });
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dz], d) => { const o = this.chunks.get(ck(x + dx, z + dz)); if (o) { c!.nb[d] = o; o.nb[d ^ 1] = c!; } });
    return c;
  }
  /** края: у редактора вокруг мира открытое небо, а в бесконечном мире куска просто ещё нет — свет в него и из него не идёт (в игре — как бедрок) */
  private pads(x: number, z: number) { if (!this.w.endless) for (const [dx, dz] of SIDES) this.chunk(x + dx, z + dz); }
  private ids(c: LC, y: number) { return this.w.chunks.get(ck(c.x, c.z))?.layers.get(y + this.min) ?? NONE; } // внутри высота — от дна мира
  private set(c: LC, y: number, i: number, sh: number, v: number) {
    let l = c.L[y]; if (l === undefined || l === FULL || l === DARK) { for (let j = c.L.length; j < y; j++) c.L[j] = FULL; l = c.L[y] = (l ?? FULL).slice(); }
    l[i] = l[i] & (240 >> sh) | v << sh;
    if (this.track) { const k = ck(c.x, c.z), q = 1 << ((i >> 10) * 4 + (i >> 4 & 3)); let t = this.touched.get(k); if (!t) this.touched.set(k, t = new Map()); y += this.min; t.set(y, (t.get(y) ?? 0) | q); }
  }

  /** в Незере света неба нет нигде, даже над крышей: 15 — только блоки */ mask = 255;
  /** байт клетки: небо << 4 | блоки; вне мира — открытое небо, под полом — темно */
  at(x: number, y: number, z: number) { if (this.stale || this.gone.size || this.dirty.size) this.settle(); y -= this.min; if (y < 0) return 0; const l = this.chunks.get(ck(x >> 6, z >> 6))?.L[y]; return (l ? l[(z & 63) << 6 | (x & 63)] : 240) & this.mask; }

  /** нижняя светлая клетка столбца (findLowestSourceY) */
  private lowest(c: LC, i: number) {
    const b = this.w.chunks.get(ck(c.x, c.z)); if (!b) return 0; let y = -1; for (const h of b.layers.keys()) if (h - this.min > y) y = h - this.min;
    for (let above = 0; y >= 0; y--) { const id = b.layers.get(y + this.min)?.[i] ?? 0; if (this.D[id] || this.shut(above, id, 5)) return y + 1; above = id; }
    return 0;
  }

  /** весь мир заново */
  full() {
    this.chunks.clear(); this.pairs.clear(); this.tables(); this.track = false; this.min = this.w.min; this.dirty.clear(); this.stale = false; this.touched.clear(); this.fresh.clear(); this.gone.clear(); this.whole = true;
    const sky = queue(), blk = queue();
    for (const b of this.w.chunks.values()) { this.chunk(b.x, b.z); this.pads(b.x, b.z); } // край мира открыт: под свес свет входит и снаружи
    for (const c of this.chunks.values()) this.columns(c, blk);
    for (const c of this.chunks.values()) this.seeds(c, sky);
    for (let j = 0; j < blk.n; j++) this.set(blk.c[j], blk.p[j] >> 12, blk.p[j] & 4095, BLOCK, blk.v[j]);
    this.grow(sky, SKY); this.grow(blk, BLOCK); free(sky, blk);
  }

  /** столбцы куска сверху вниз слоями: небо до первой преграды; источники света — в blk */
  private columns(c: LC, blk: Queue) {
    const { D, E, S } = this; c.L = []; c.low.fill(0);
    const b = this.w.chunks.get(ck(c.x, c.z)); if (!b) return; const ys = [...b.layers.keys()].map(y => y - this.min), open = new Uint8Array(N).fill(1), top = Math.max(-1, ...ys); let left = N, above: Uint16Array = NONE;
    for (let y = top; y >= 0; y--) {
      const l = b.layers.get(y + this.min) ?? NONE;
      if (!left) { if (l !== NONE) for (let i = 0; i < N; i++) { const v = E[l[i]]; if (v) blk.push(c, y << 12 | i, v); } } // глубже неба нет нигде — только источники
      else if (l !== NONE || above !== NONE) for (let i = 0; i < N; i++) { const id = l[i]; if (E[id]) blk.push(c, y << 12 | i, E[id]);
        if (open[i] && (D[id] || (S[id] || S[above[i]]) && this.shut(above[i], id, 5))) { open[i] = 0; c.low[i] = y + 1; left--; } }
      above = l;
      if (left === N) c.L[y] = FULL; else if (!left) c.L[y] = DARK; else { const o = c.L[y] = new Uint8Array(N); for (let i = 0; i < N; i++) if (open[i]) o[i] = 240; }
    }
  }
  /** раздают свет только клетки у края тени: выше соседнего столбца — и так светло. side — только столбцы этого края (0 восток, 1 запад, 2 юг, 3 север) */
  private seeds(c: LC, sky: Queue, side = -1) {
    const lo = c.low, [e, w, s, n] = c.nb;
    const step = side < 0 || side > 1 ? 1 : 64, from = side === 0 ? 63 : side === 2 ? N - 64 : 0, to = side === 3 ? 64 : N;
    for (let i = from; i < to; i += step) {
      const x = i & 63, a = lo[i];
      const h = Math.max(a, x < 63 ? lo[i + 1] : e ? e.low[i - 63] : 0, x ? lo[i - 1] : w ? w.low[i + 63] : 0, i < N - 64 ? lo[i + 64] : s ? s.low[i & 63] : 0, i > 63 ? lo[i - 64] : n ? n.low[i + N - 64] : 0);
      if (a) sky.push(c, a << 12 | i, 15);
      for (let y = a ? a + 1 : 0; y < h; y++) sky.push(c, y << 12 | i, 15);
    }
  }
  /** один кусок пришёл или ушёл: его прежний свет убрать (и у соседей, что держалось на нём), посчитать кусок заново, на стыке — раздать в обе стороны */
  private rechunk(k: number) {
    const [x, z] = ckXZ(k), c = this.chunk(x, z), b = this.w.chunks.get(k); this.track = this.watch;
    if (b) this.pads(x, z);
    let top = c.L.length; if (b) for (const y of b.layers.keys()) top = Math.max(top, y - this.min + 1); for (const n of c.nb) if (n) top = Math.max(top, n.L.length);
    const down = [queue(), queue()], up = [queue(), queue()], old = c.L; // 0 — блоки, 1 — небо
    const blk = queue(); this.columns(c, blk); const { L } = c; c.L = Array.from({ length: top + 1 }, () => DARK); this.lamps.n = 0; // пока убавляем — внутри темно
    // первый шаг убавления: клетки соседей у стыка. Где и у нас, и у соседа вся высота — открытое небо, раздавать нечего (раньше туда шли десятки тысяч клеток)
    for (let y = 0; y <= top; y++) { const l = old[y] ?? FULL, sky = (L[y] ?? FULL) === FULL;
      for (let d = 0; d < 4; d++) { const t = c.nb[d]; if (!t) continue; const m = t.L[y] ?? FULL; if (m === DARK || m === FULL && sky && l === FULL) continue;
        for (let j = 0; j < 64; j++) { const i = d === 0 ? j << 6 | 63 : d === 1 ? j << 6 : d === 2 ? N - 64 + j : j, I = d === 0 ? i - 63 : d === 1 ? i + 63 : d === 2 ? j : N - 64 + j, o = (t.L[y] ?? FULL)[I], v = l[i], p = y << 12 | I;
          const os = o >> 4, ob = o & 15; if (os) { if (os >= (v >> 4 || 1)) up[1].push(t, p, os); else { this.set(t, y, I, SKY, 0); down[1].push(t, p, os); } }
          if (ob) { if (ob >= (v & 15 || 1)) up[0].push(t, p, ob); else { this.set(t, y, I, BLOCK, 0); down[0].push(t, p, ob); const e = this.E[this.ids(t, y)[I]]; if (e) this.lamps.push(t, p, e); } } } } }
    this.shrink(down[1], SKY, up[1]); this.shrink(down[0], BLOCK, up[0]); c.L = L;
    for (let j = 0; j < blk.n; j++) this.set(c, blk.p[j] >> 12, blk.p[j] & 4095, BLOCK, blk.v[j]);
    const gone = !b && this.w.endless; if (gone) this.unlink(k, c); else this.seeds(c, up[1]);
    c.nb.forEach((n, d) => n && this.seeds(n, up[1], d ^ 1));
    for (let j = 0; j < blk.n; j++) up[0].push(blk.c[j], blk.p[j], blk.v[j]);
    this.grow(up[1], SKY); this.light(up[0]); free(...down, ...up, blk); if (this.watch) this.fresh.add(k);
  }
  /** куски без блоков, вокруг которых тоже пусто, хранить незачем */
  private forget() {
    for (const [k, c] of this.chunks) { if (this.w.chunks.has(k) || SIDES.some(([dx, dz]) => this.w.chunks.has(ck(c.x + dx, c.z + dz))) || c.L.some(l => l !== FULL && l.some(v => v !== 240))) continue; // чужой свет огибает угол — ещё нужен
      this.unlink(k, c); if (this.watch) this.fresh.add(k); }
  }
  private unlink(k: number, c: LC) { c.nb.forEach((n, d) => { if (n) n.nb[d ^ 1] = null; }); this.chunks.delete(k); }

  /** прибавить: из каждой клетки очереди — соседям */
  private grow(q: Queue, sh: number) {
    const { D, S } = this, spare = [queue(), queue()]; let turn = 0;
    while (q.n) {
      const next = spare[turn ^= 1]; next.n = 0; let was: LC | null = null, wy = -1, ids: Uint16Array = NONE; // слой блоков — у клеток подряд чаще всего один
      for (let j = 0; j < q.n; j++) {
        const c = q.c[j], p = q.p[j], y = p >> 12, i = p & 4095, x = i & 63, v = (c.L[y] ? c.L[y][i] : 240) >> sh & 15; if (v < 2) continue;
        if (c !== was || y !== wy) { was = c; wy = y; ids = this.ids(c, y); } const from = ids[i];
        for (let d = 0; d < 6; d++) {
          let t = c, Y = y, I = i;
          if (d === 0) { if (x < 63) I++; else { t = c.nb[0]!; I -= 63; } } else if (d === 1) { if (x) I--; else { t = c.nb[1]!; I += 63; } }
          else if (d === 2) { if (i < N - 64) I += 64; else { t = c.nb[2]!; I &= 63; } } else if (d === 3) { if (i > 63) I -= 64; else { t = c.nb[3]!; I += N - 64; } }
          else if (d === 4) Y++; else if (!Y--) continue;
          if (!t) { if (sh === SKY || this.w.endless) continue; t = this.chunk(c.x + (d === 0 ? 1 : d === 1 ? -1 : 0), c.z + (d === 2 ? 1 : d === 3 ? -1 : 0)); }
          const l = t.L[Y], o = (l ? l[I] : 240) >> sh & 15; if (v - 1 <= o) continue;
          const id = (t === c && Y === y ? ids : this.ids(t, Y))[I], nv = v - (D[id] || 1); if (nv <= o || (S[from] || S[id]) && this.shut(from, id, d)) continue;
          this.set(t, Y, I, sh, nv); if (nv > 1) next.push(t, Y << 12 | I, nv);
        }
      }
      q = next;
    }
    free(...spare);
  }
  /** убавить: что слабее — держалось на этой клетке; что не слабее — раздаст свет заново (в up) */
  private shrink(q: Queue, sh: number, up: Queue) {
    const spare = [queue(), queue()]; let turn = 0;
    while (q.n) {
      const next = spare[turn ^= 1]; next.n = 0;
      for (let j = 0; j < q.n; j++) {
        const c = q.c[j], p = q.p[j], y = p >> 12, i = p & 4095, x = i & 63, v = q.v[j];
        for (let d = 0; d < 6; d++) {
          let t = c, Y = y, I = i;
          if (d === 0) { if (x < 63) I++; else { t = c.nb[0]!; I -= 63; } } else if (d === 1) { if (x) I--; else { t = c.nb[1]!; I += 63; } }
          else if (d === 2) { if (i < N - 64) I += 64; else { t = c.nb[2]!; I &= 63; } } else if (d === 3) { if (i > 63) I -= 64; else { t = c.nb[3]!; I += N - 64; } }
          else if (d === 4) Y++; else if (!Y--) continue;
          if (!t) continue;
          const l = t.L[Y], o = (l ? l[I] : 240) >> sh & 15; if (!o) continue;
          if (o >= v) { up.push(t, Y << 12 | I, o); continue; }
          this.set(t, Y, I, sh, 0); next.push(t, Y << 12 | I, o);
          if (sh === BLOCK) { const e = this.E[this.ids(t, Y)[I]]; if (e) this.lamps.push(t, Y << 12 | I, e); }
        }
      }
      q = next;
    }
    free(...spare);
  }
  private readonly lamps = new Queue(); // источники, погашенные по дороге: зажечь после убавления

  /** блоки в этих клетках сменились (мир уже новый): досчитать только задетое; что задето — в touched (при watch) */
  update(cells: [number, number, number][]) {
    this.tables(); this.track = this.watch;
    const sd = queue(), su = queue(), bd = queue(), bu = queue(), cols = new Set<string>(); this.lamps.n = 0;
    for (const [x, wy, z] of cells) {
      const y = wy - this.min, cx = x >> 6, cz = z >> 6, c = this.chunk(cx, cz), i = (z & 63) << 6 | (x & 63), p = y << 12 | i, k = x + ',' + z;
      this.pads(cx, cz);
      if (!cols.has(k)) { cols.add(k); const a = c.low[i], b = c.low[i] = this.lowest(c, i);
        for (let Y = a; Y < b; Y++) { this.set(c, Y, i, SKY, 0); sd.push(c, Y << 12 | i, 15); }
        for (let Y = b; Y < a; Y++) { this.set(c, Y, i, SKY, 15); su.push(c, Y << 12 | i, 15); } }
      const l = c.L[y], v = l ? l[i] : 240;
      if (y >= c.low[i]) { sd.push(c, p, 15); su.push(c, p, 15); } else { if (v >> 4) this.set(c, y, i, SKY, 0); sd.push(c, p, v >> 4 || 1); }
      if (v & 15) this.set(c, y, i, BLOCK, 0); bd.push(c, p, v & 15 || 1);
      const e = this.E[this.ids(c, y)[i]]; if (e) this.lamps.push(c, p, e);
    }
    this.shrink(sd, SKY, su); this.shrink(bd, BLOCK, bu); this.grow(su, SKY); this.light(bu); free(sd, su, bd, bu);
  }
  private light(up: Queue) { const q = this.lamps; for (let j = 0; j < q.n; j++) { const c = q.c[j], y = q.p[j] >> 12, i = q.p[j] & 4095, v = c.L[y] ? c.L[y][i] & 15 : 0; if (v < q.v[j]) this.set(c, y, i, BLOCK, q.v[j]); up.push(c, q.p[j], q.v[j]); } this.grow(up, BLOCK); }

  // ─── УЧЁТ ПРАВОК: мир сообщает, что блок сменился (World.lit), досчёт — когда свет спросят
  private dirty = new Map<number, [number, number, number]>(); private stale = true; private gone = new Set<number>(); // gone — куски, что пришли или ушли
  /** блок сменился: свет задет, только если он светит, гасит или закрывает иначе (hasDifferentLightProperties) */
  mark(x: number, y: number, z: number, a: number, b: number) {
    if (this.stale) return; this.tables(); if (this.D[a] === this.D[b] && this.E[a] === this.E[b] && !this.S[a] && !this.S[b]) return;
    this.dirty.set(cellKey(x, y, z), [x, y, z]); if (this.dirty.size > 50000) this.reset(); // столько правок дешевле посчитать заново
  }
  /** мир сменился целиком — при первом же вопросе всё заново; k — пришёл или ушёл один кусок, досчитать его */
  reset(k?: number) { if (k !== undefined) { if (!this.stale) this.gone.add(k); return; } this.stale = true; this.dirty.clear(); this.gone.clear(); }
  /** досчитать накопившееся; true — что-то изменилось (all — весь свет заново) */
  settle(): false | 'cells' | 'all' {
    if (this.gone.size > 4 && this.gone.size * 2 > this.w.chunks.size) this.stale = true; // сменилось больше половины мира
    if (this.stale) { this.full(); return 'all'; }
    if (this.gone.size) { this.tables(); const ks = [...this.gone]; this.gone.clear(); for (const k of ks) this.rechunk(k); this.forget(); if (!this.dirty.size) return 'cells'; }
    if (!this.dirty.size) return false; const c = [...this.dirty.values()]; this.dirty.clear(); this.update(c); return 'cells';
  }

  /** слушатель новый: в следующий раз отдать всё */ again() { this.whole = true; }
  /** что отдать картинке: весь свет или только сменившиеся клетки 16×16; ничего нового — null */
  take(): Sent | null {
    this.settle(); const list: Sent['list'] = [], parts: Uint8Array[] = []; let size = 0; const put = (l: Uint8Array) => { if (l === DARK) return -1; const at = size; parts.push(l); size += l.length; return at; };
    const bytes = () => { const o = new Uint8Array(size); let at = 0; for (const l of parts) { o.set(l, at); at += l.length; } return o; };
    if (this.whole) { this.whole = false; this.touched.clear(); this.pack();
      for (const c of this.chunks.values()) c.L.forEach((l, y) => { if (l !== FULL) list.push([c.x, c.z, y + this.min, -1, put(l)]); });
      return { all: true, min: this.min, list, bytes: bytes() }; }
    if (!this.touched.size && !this.fresh.size) return null;
    for (const k of this.fresh) { const [x, z] = ckXZ(k); this.touched.delete(k); list.push([x, z, 0, -2, -1]); this.chunks.get(k)?.L.forEach((l, y) => { if (l !== FULL) list.push([x, z, y + this.min, -1, put(l)]); }); } this.fresh.clear();
    for (const [k, ys] of this.touched) { const c = this.chunks.get(k)!; for (const [y, bits] of ys) { const l = c.L[y - this.min]; for (let q = 0; q < 16; q++) if (bits >> q & 1) { const o = new Uint8Array(256), at = (q >> 2) * 1024 + (q & 3) * 16; for (let j = 0; j < 16; j++) o.set(l.subarray(at + j * 64, at + j * 64 + 16), j * 16); list.push([c.x, c.z, y, q, put(o)]); } } }
    this.touched.clear(); return { all: false, min: this.min, list, bytes: bytes() };
  }

  /** целиком светлые и тёмные слои — общими; сколько байт занято */
  pack() {
    let n = 0; for (const c of this.chunks.values()) for (let y = 0; y < c.L.length; y++) { const l = c.L[y]; if (l === FULL || l === DARK) continue; const a = l[0]; if ((a === 240 || !a) && l.every(v => v === a)) c.L[y] = a ? FULL : DARK; else n += N; }
    return n;
  }
}

/** свет сообщением: [кусок x, z, высота, клетка 16×16 (−1 — весь слой, −2 — забыть прежний свет куска), где в bytes лежат её байты (−1 — темно)]; чего нет — открытое небо.
 *  Байты — одним массивом: он переходит на страницу без копии. Раньше шли строкой, и страница разбирала их по букве: кусок новой земли — больше миллиона, на телефоне это рывок */
export type Sent = { all: boolean, min: number, list: [number, number, number, number, number][], bytes: Uint8Array };
/** копия света у картинки: из сообщений ядра */
export class LightCopy {
  private L = new Map<number, Map<number, Uint8Array>>(); private min = 0;
  apply(e: Sent) {
    if (e.all) { this.L.clear(); this.min = e.min; }
    let own: Uint8Array | null = null, from = 0, whose = NaN; // слои куска идут подряд — одна копия на кусок: сотни своих массивов стоили дороже самих байтов, а вид на всю посылку держал бы её в памяти
    for (let n = 0; n < e.list.length; n++) { const [cx, cz, y, q, at] = e.list[n];
      const k = ck(cx, cz); let c = this.L.get(k); if (!c) this.L.set(k, c = new Map());
      if (q === -2) { this.L.delete(k); own = null; continue; }
      if (q < 0) { if (at < 0) { c.set(y, DARK); continue; } if (k !== whose || !own) { let to = at + N; for (let j = n + 1; j < e.list.length && e.list[j][0] === cx && e.list[j][1] === cz && e.list[j][3] === -1; j++) if (e.list[j][4] >= 0) to = e.list[j][4] + N; own = e.bytes.slice(from = at, to); whose = k; }
        c.set(y, own.subarray(at - from, at - from + N)); continue; }
      let l = c.get(y); if (!l || l === DARK) c.set(y, l = (l ?? FULL).slice()); const to = (q >> 2) * 1024 + (q & 3) * 16; for (let j = 0; j < 16; j++) if (at < 0) l.fill(0, to + j * 64, to + j * 64 + 16); else l.set(e.bytes.subarray(at + j * 16, at + j * 16 + 16), to + j * 64);
    }
  }
  /** свет куска уже прислан */ has(cx: number, cz: number) { return this.L.has(ck(cx, cz)); }
  layer(cx: number, cz: number, y: number) { return this.L.get(ck(cx, cz))?.get(y); }
  /** глухой блок сломан: пока ядро не прислало свет, в клетке — догадка по соседям. Внутри блока было темно, и место на кадр чернело (заметил пользователь 2026-12-26) */
  open(x: number, y: number, z: number) {
    let l = this.layer(x >> 6, z >> 6, y); if (!l) return; if (l === DARK) this.L.get(ck(x >> 6, z >> 6))!.set(y, l = DARK.slice()); let sky = 0, blk = 0; for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const v = this.at(x + a, y + b, z + c); sky = Math.max(sky, b > 0 && v >> 4 === 15 ? 16 : v >> 4); blk = Math.max(blk, v & 15); }
    l[(z & 63) << 6 | (x & 63)] = Math.max(0, sky - 1) << 4 | Math.max(0, blk - 1);
  }
  at(x: number, y: number, z: number) { if (y < this.min) return 0; const l = this.L.get(ck(x >> 6, z >> 6))?.get(y); return l ? l[(z & 63) << 6 | (x & 63)] : 240; }
}
