// Мир блоков: куски 64×64 (по x,z), в куске — слои по высоте, слой — Uint16Array(64×64) номеров из палитры.
// Миллионы блоков (мир, заполненный внутри) — это несколько МБ, а не сотни МБ строк в Map.
// Снаружи — как Map<'x,y,z', состояние>: get/set/delete/has/keys/…, чтобы правки постройки остались простыми.
import { chunkMod, tally } from './chunkFast.ts';
import { Store } from './store.ts';
import { spot } from './mend.ts';
import { softly } from './soft.ts';

/** биомы куска: 16×16 клеток 4×4×4 в слое; names — имена по номерам */ export type Area = { ids: Uint8Array, names: string[], /** число мира — от него зависит, как размыта граница биомов (soft.ts) */ seed?: string };
export const CH = 64;
/** номера столбцов куска — черновик для topsOf */ const REST = new Uint16Array(CH * CH);
export const SLAB = 8; // высота клетки пересборки картинки (клетка — 16×16×SLAB, как секции 16×16×16 в игре)
export const cellId = (b: number, qx: number, qz: number) => b * 16 + qz * 4 + qx; // b — слой по высоте (y / SLAB), qx, qz — 0…3
export const ck = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
export const ckXZ = (k: number) => [Math.floor(k / 65536) - 32768, k % 65536 - 32768];
const K = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
/** «x,y,z» → [x, y, z] без split и map (горячее место: каждое обращение к миру по ключу) */
export function P3(k: string): [number, number, number] {
  const a = k.indexOf(','), b = k.indexOf(',', a + 1);
  return [+k.slice(0, a), +k.slice(a + 1, b), +k.slice(b + 1)];
}
/** клетка одним числом (Э2): x, z — ±2^20, y — ±1024; ключ Map без строк */
export const pack = (x: number, y: number, z: number) => ((x + 1048576) * 2048 + y + 1024) * 2097152 + (z + 1048576);
type Chunk = { x: number, z: number, layers: Map<number, Uint16Array>, ln: Map<number, number>, /** те же слои подряд с высоты −64: «что в клетке» — самый частый вопрос ядра */ a: (Uint16Array | null)[], /** метка последней правки: не сменилась — в куске всё прежнее */ n: number,
  /** сколько каких блоков было, когда кусок пришёл: n — та метка, ids и num — номера и количества. Не правили — уходя, пересчитывать нечего */ sum?: { n: number, ids: number[], num: Int32Array }, /** память всех пришедших слоёв одним блоком */ buf?: Uint16Array, /** оглавление куска в Store */ toc?: number, st?: Store };
/** память ушедших кусков — следующим: за полёт кусков сотни, и каждый заводил полторы сотни массивов на мегабайт с лишним */ const SPARE: Uint16Array[] = [];
const roomFor = (n: number) => { const i = SPARE.findIndex(b => b.length >= n); return i < 0 ? new Uint16Array(n) : SPARE.splice(i, 1)[0].fill(0, 0, n); };
let stamp = 0; const blank = (x: number, z: number): Chunk => ({ x, z, layers: new Map(), ln: new Map(), a: [], n: ++stamp });
const lay = (c: Chunk, y: number, l: Uint16Array | null) => { c.st?.put(c, y, l); if (l) c.layers.set(y, l); else { c.layers.delete(y); c.ln.delete(y); } const i = y + 64; if (i >= 0) { while (c.a.length <= i) c.a.push(null); c.a[i] = l; } };
// ln — блоков в слое (пустой слой удаляется)
/** зона структуры игры: какая, при каком числе, коробки (клетки, включая обе) и считается ли вся коробка целиком (StructureSpawnOverride) */
export type Zone = { id: string, seed: string, boxes: number[][], full?: boolean, /** остров Края: бой с драконом (entity/monster/dragonFight.ts) */ fight?: object };
export type Dump = { pal: string[], c: [number, number, [number, number[]][]][], v?: [string, string][], vd?: string, z?: [string, Zone][], /** нижний и верхний слой, если не 0…1023 */ h?: [number, number] }; // палитра; [cx, cz, [y, RLE: длина, номер, …][]]; биомы: клетка 4×4×4 → биом, биом мира

export class World {
  /** слои — в памяти, которую видят модули на Rust (мир ядра) */ store: Store | null = null; keep(/** сколько памяти сразу, МБ */ mb?: number) { let s: Store; try { s = this.store = new Store(() => this.chunks.values(), mb); } catch { return this; } /* устройство не дало памяти — обычные массивы, и модули не берутся */ this.revs = s.revs; s.moved.push(() => { this.revs = s.revs; }); return this; }
  private born(c: Chunk) { if (this.store) { c.st = this.store; this.store.add(c); } return c; }
  pal: string[] = ['']; cnt: number[] = [0]; private pid = new Map<string, number>();
  chunks = new Map<number, Chunk>(); size = 0; ver = 0;
  // сколько раз менялся участок 8×8×8 (номер — по кругу: чужая правка — лишь лишняя проверка) и куски целиком: кто запомнил блоки вокруг, узнаёт, что они те же
  private revs = new Uint32Array(16384); private bulk = 0;
  /** сумма правок в коробке (клетки включительно); та же — там ничего не менялось. ver — то же про весь мир */
  revOf(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { let n = this.bulk; for (let x = x0 >> 3; x <= x1 >> 3; x++) for (let z = z0 >> 3; z <= z1 >> 3; z++) for (let y = y0 >> 3; y <= y1 >> 3; y++) n += this.revs[(y & 15) << 10 | (z & 31) << 5 | x & 31]; return n; }
  /** правки кусков целиком — модулю поиска пути (ai/pathFast.ts) */ get whole() { return this.bulk; }
  /** кусок, который спрашивали последним: спрашивают почти всегда рядом */ private hot: Chunk | null = null;
  /** и вообще недавние: общая таблица — на сотни кусков и с длинными номерами, а мобы ищут место по всей округе вразброс */ private close: (Chunk | null)[] = Array(256).fill(null);
  /** нижний и верхний слой мира: у редактора — 0…1023, у одиночного мира — −64…319 */
  min = 0; max = 1023;
  // биомы — клетками 4×4×4, как в игре (ключ «x/4,y/4,z/4»); нет записи — биом мира (bioDef). bioVer — менялись ли (кэш цветов картинки)
  bio = new Map<string, string>(); bioDef = 'plains'; bioVer = 0; bioDirty = false;
  zones = new Map<string, Zone>(); // зоны структур (номер → зона): core/structure
  touched = new Set<number>(); unsaved = new Set<number>(); // куски для пересборки / для записи
  // случайные тики (Э3): сколько тикающих блоков в каждой секции 16×16×16 (LevelChunkSection.tickingBlockCount) — секции без них
  // пропускаются. Столбец 16×16 → счётчики по y/16 + 64. Включает Level (ядро), в главном потоке не ведётся
  rtCols: Map<number, Uint16Array> | null = null; private rtIs: (id: number) => boolean = () => false; private rtC: number[] = [];
  private rt(id: number) { let v = this.rtC[id]; if (v === undefined) v = this.rtC[id] = id && this.rtIs(id) ? 1 : 0; return v; }
  private col(x: number, z: number) { return ((x >> 4) + 65536) * 131072 + ((z >> 4) + 65536); }
  private rtAdd(x: number, y: number, z: number, d: number) {
    const k = this.col(x, z); let c = this.rtCols!.get(k);
    if (!c) this.rtCols!.set(k, c = new Uint16Array(128)); c[(y >> 4) + 64] += d;
  }
  /** вести счётчики тикающих блоков (is — тикает ли состояние); пересчитать весь мир */
  countTicking(is: (id: number) => boolean) {
    this.rtIs = is; this.rtC = []; this.rtCols = new Map();
    for (const c of this.chunks.values()) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (l[i] && this.rt(l[i])) this.rtAdd(c.x * CH + (i & 63), y, c.z * CH + (i >> 6), 1);
  }
  /** свет (light.ts): узнаёт о каждой смене блока; reset — мир сменился целиком или куском */
  lit: { mark(x: number, y: number, z: number, a: number, b: number): void, reset(k?: number): void } | null = null;
  track = true; // false — мир ядра (поток ядра не рисует и не пишет проект): без учёта задетых клеток — это треть времени правки
  // какие клетки куска задеты (16×16 по горизонтали, SLAB по высоте — как секции в игре): картинка пересобирает только их;
  // null — весь кусок (загрузка, подгрузка). Номер клетки — cellId(слой, x/16, z/16)
  touchedY = new Map<number, Set<number> | null>();
  /** блок тот же, а нарисовать его надо иначе (крышка сундука) */
  redraw(x: number, y: number, z: number) { this.touch(ck(Math.floor(x / 64), Math.floor(z / 64)), x & 63, y, z & 63); }
  private touch(k: number, lx?: number, y?: number, lz?: number) {
    this.touched.add(k);
    if (y == null) { this.touchedY.set(k, null); return; }
    let s = this.touchedY.get(k); if (s === null) return; if (!s) this.touchedY.set(k, s = new Set());
    // блок и его соседи (грани, углы воды, соединённые текстуры смотрят на ±1): все клетки, куда они попадают
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const x = lx! + dx, z = lz! + dz; if (x < 0 || x > 63 || z < 0 || z > 63) continue;
      s.add(cellId(Math.floor((y + dy) / SLAB), x >> 4, z >> 4));
    }
  }
  /** бесконечный мир: куска нет — в него ничего не ставится (он ещё не создан или выгружен) */ endless = false;
  /** бесконечный мир: что поменяли против созданного: кусок → клетка (mend.ts) → номер состояния */ edits: Map<number, Map<number, number>> | null = null;
  /** как блок выглядит: у листвы distance и persistent на картинку не влияют. Сломал один блок кроны — у соседей меняется distance, тик за тиком, и кусок зря пересобирался по 8 раз (замер 2026-12-26) */
  private faces: number[] = []; private face1 = new Map<string, number>();
  private face(id: number) { let f = this.faces[id]; if (f === undefined) { const s = this.pal[id], k = /_leaves\[/.test(s) ? s.replace(/\b(distance|persistent)=\w+,?/g, '') : /^minecraft:fire\[/.test(s) ? s.replace(/\bage=\d+,?/, '') : s; f = this.face1.get(k) ?? id; if (f === id) this.face1.set(k, id); this.faces[id] = f; } return f; }
  /** картинка (chunks.ts): глухой ли куб этот номер; нет её — не спрашиваем */ solid: ((id: number) => boolean) | null = null;
  /** глухой куб сменился глухим, а вокруг все глухие: не видно ни его, ни разницы. Трава под стволами и грибами темнеет в землю — в свежих джунглях это половина всех пересборок, пока игрок стоит (замер 2026-12-29) */
  private buried(x: number, y: number, z: number, o: number, v: number) { const s = this.solid; return !!s && s(o) && s(v) && s(this.idAt(x, y + 1, z)) && s(this.idAt(x, y - 1, z)) && s(this.idAt(x + 1, y, z)) && s(this.idAt(x - 1, y, z)) && s(this.idAt(x, y, z + 1)) && s(this.idAt(x, y, z - 1)); }
  private noted(k: number, y: number, i: number, v: number) { let m = this.edits!.get(k); if (!m) this.edits!.set(k, m = new Map()); m.set(spot(y, i), v); }
  id(s: string) { if (!s) return 0; let i = this.pid.get(s); if (i == null) { this.pid.set(s, i = this.pal.length); this.pal.push(s); this.cnt.push(0); } return i; }
  idAt(x: number, y: number, z: number) { let c = this.hot; const X = x >> 6, Z = z >> 6; if (!c || c.x !== X || c.z !== Z) { const i = (X & 15) << 4 | Z & 15; let n = this.close[i]; if (!n || n.x !== X || n.z !== Z) { n = this.chunks.get(ck(X, Z)) ?? null; if (!n) return 0; this.close[i] = n; } this.hot = c = n; } const l = y >= -64 ? c.a[y + 64] : c.layers.get(y); return l ? l[(z & 63) << 6 | (x & 63)] : 0; }
  at(x: number, y: number, z: number) { return this.pal[this.idAt(x, y, z)] || undefined; }
  setId(x: number, y: number, z: number, v: number) {
    const cx = x >> 6, cz = z >> 6, k = ck(cx, cz); let c = this.chunks.get(k);
    if (!c) { if (!v || this.endless) return; this.chunks.set(k, c = this.born(blank(cx, cz))); }
    let l = c.layers.get(y); if (!l) { if (!v) return; lay(c, y, l = this.store?.take() ?? new Uint16Array(CH * CH)); c.ln.set(y, 0); }
    const i = (z & 63) << 6 | (x & 63), o = l[i]; if (o === v) return;
    l[i] = v; c.n = ++stamp; this.revs[(y >> 3 & 15) << 10 | (z >> 3 & 31) << 5 | x >> 3 & 31]++; if (this.edits) this.noted(k, y, i, v); this.cnt[o]--; this.cnt[v]++; this.lit?.mark(x, y, z, o, v);
    if (this.rtCols && (this.rt(o) || this.rt(v))) { if (this.rt(o)) this.rtAdd(x, y, z, -1); if (this.rt(v)) this.rtAdd(x, y, z, 1); }
    if (!o) { this.size++; c.ln.set(y, c.ln.get(y) + 1); }
    else if (!v) { this.size--; const n = c.ln.get(y) - 1; if (n) c.ln.set(y, n); else lay(c, y, null); }
    const lx = x & 63, lz = z & 63; this.ver++; if (!this.track) return; this.unsaved.add(k); if (o && v && (this.face(o) === this.face(v) || this.buried(x, y, z, o, v))) return; this.touch(k, lx, y, lz);
    // грань на краю куска видна (или нет) соседнему куску — его тоже пересобираем (там это его край: x 63 или 0)
    if (lx === 0) this.touch(ck(cx - 1, cz), 64, y, lz); else if (lx === 63) this.touch(ck(cx + 1, cz), -1, y, lz);
    if (lz === 0) this.touch(ck(cx, cz - 1), lx, y, 64); else if (lz === 63) this.touch(ck(cx, cz + 1), lx, y, -1);
  }
  /** слой куска разом (остров в миллион блоков): runs — [сколько клеток, номер, …], 0 — не трогать, n — pal[n − 1] ('' — воздух) */
  patch(cx: number, cz: number, y: number, runs: number[], pal: string[]) {
    const k = ck(cx, cz), ids = pal.map(s => this.id(s)); let c = this.chunks.get(k); if (!c) { if (this.endless) return; this.chunks.set(k, c = this.born(blank(cx, cz))); }
    let l = c.layers.get(y); if (!l) lay(c, y, l = this.store?.take() ?? new Uint16Array(CH * CH)); c.n = ++stamp; let n = c.ln.get(y) ?? 0, i = 0;
    for (let j = 0; j < runs.length; j += 2) { const to = i + runs[j]; if (!runs[j + 1]) { i = to; continue; } const v = ids[runs[j + 1] - 1];
      for (; i < to; i++) { const o = l[i]; if (o === v) continue; l[i] = v; if (this.edits) this.noted(k, y, i, v); this.cnt[o]--; this.cnt[v]++; this.lit?.mark(cx * CH + (i & 63), y, cz * CH + (i >> 6), o, v); if (!o) { this.size++; n++; } else if (!v) { this.size--; n--; }
        if (this.rtCols) { if (this.rt(o)) this.rtAdd(cx * CH + (i & 63), y, cz * CH + (i >> 6), -1); if (this.rt(v)) this.rtAdd(cx * CH + (i & 63), y, cz * CH + (i >> 6), 1); } } }
    if (n) c.ln.set(y, n); else lay(c, y, null);
    this.ver++; this.bulk++; if (!this.track) return; this.touch(k); this.unsaved.add(k); for (let q = 8; q < 64; q += 16) { this.touch(ck(cx - 1, cz), 64, y, q); this.touch(ck(cx + 1, cz), -1, y, q); this.touch(ck(cx, cz - 1), q, y, 64); this.touch(ck(cx, cz + 1), q, y, -1); }
  }
  // как у Map
  get(k: string) { const [x, y, z] = P3(k); return this.at(x, y, z); }
  has(k: string) { return !!this.get(k); }
  set(k: string, v: string) { const [x, y, z] = P3(k); this.setId(x, y, z, this.id(v)); return this; }
  delete(k: string) { const [x, y, z] = P3(k), had = !!this.idAt(x, y, z); this.setId(x, y, z, 0); return had; }
  *entries(): Generator<[string, string]> { for (const c of this.chunks.values()) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (l[i]) yield [K(c.x * CH + (i & 63), y, c.z * CH + (i >> 6)), this.pal[l[i]]]; }
  *keys() { for (const [k] of this.entries()) yield k; }
  [Symbol.iterator]() { return this.entries(); }
  /** бесконечный мир: биомы созданных кусков, клетками 4×4×4 — ids по порядку y, z, x */ areas = new Map<number, Area>(); readonly soft = softly((x, z) => this.areas.get(ck(x, z)), () => this.min);
  biomeAt(x: number, y: number, z: number): string { const a = this.areas.size ? this.soft.at(x, y, z) : undefined; if (a) return a; return this.bio.size ? this.bio.get((x >> 2) + ',' + (y >> 2) + ',' + (z >> 2)) ?? this.bioDef : this.bioDef; }
  /** клетка биома q («x/4,y/4,z/4»): b — биом (null или биом мира — как у мира); картинка кусков рядом пересоберётся (цвета смешиваются на 2 блока) */
  setBiome(q: string, b: string | null) {
    if (q.startsWith('s:')) { if (b) { const { mobs, flow, ...z } = JSON.parse(b); this.zones.set(q.slice(2), z); } else this.zones.delete(q.slice(2)); this.bioDirty = true; return; } // зона структуры — той же дорогой: история и сохранение у них общие
    if (b && b !== this.bioDef) { if (this.bio.get(q) === b) return; this.bio.set(q, b); } else if (!this.bio.delete(q)) return;
    this.bioVer++; this.bioDirty = true; const [qx, , qz] = q.split(',').map(Number);
    for (const cx of new Set([(qx * 4 - 2) >> 6, (qx * 4 + 5) >> 6])) for (const cz of new Set([(qz * 4 - 2) >> 6, (qz * 4 + 5) >> 6])) if (this.chunks.has(ck(cx, cz))) this.touch(ck(cx, cz));
  }
  /** биомы из файлов мира (подгрузка всего мира): разом, без сохранения в проект и без пересборки каждой клетки — кусок и так строится */
  addBiomes(list: Iterable<[string, string]>) { let n = 0; for (const [q, b] of list) if (b !== this.bioDef && !this.bio.has(q)) { this.bio.set(q, b); n++; } if (n) this.bioVer++; }
  setBiomeDef(b: string) { if (b === this.bioDef) return; this.bioDef = b; for (const [q, v] of [...this.bio]) if (v === b) this.bio.delete(q); this.bioVer++; this.bioDirty = true; for (const k of this.chunks.keys()) this.touch(k); }
  states() { return this.pal.filter((s, i) => i && this.cnt[i] > 0); }
  clear() { this.lit?.reset(); for (const k of this.chunks.keys()) { this.touch(k); this.unsaved.add(k); } if (this.store) { for (const c of this.chunks.values()) this.store.drop(c); this.store.clash = 0; } this.chunks.clear(); this.hot = null; this.close.fill(null); this.bulk++; this.size = 0; this.cnt.fill(0); this.rtCols?.clear(); this.ver++; }

  // ключи в коробке — только по кускам и слоям, которые в неё попадают
  *keysIn(a: number[], b: number[]) {
    for (const c of this.chunks.values()) {
      const x0 = Math.max(a[0], c.x * CH), x1 = Math.min(b[0], c.x * CH + CH - 1), z0 = Math.max(a[2], c.z * CH), z1 = Math.min(b[2], c.z * CH + CH - 1);
      if (x0 > x1 || z0 > z1) continue;
      for (const [y, l] of c.layers) if (y >= a[1] && y <= b[1]) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (l[(z & 63) << 6 | (x & 63)]) yield K(x, y, z);
    }
  }
  /** верхний занятый y столбика; пусто — min − 1 */
  top(x: number, z: number) { const c = this.chunks.get(ck(x >> 6, z >> 6)); let t = this.min - 1; if (!c) return t; const i = (z & 63) << 6 | (x & 63); for (let q = c.a.length - 1; q >= 0; q--) { const l = c.a[q]; if (l && l[i]) return Math.max(t, q - 64); } /* сверху вниз — до первого блока */ for (const [y, l] of c.layers) if (y > t && l[i]) t = y; return t; }
  /** то же сразу для всего куска: слои сверху вниз, пока не найдены все. По столбику — вдвое дороже: слоёв сотни (запись с телефона 2026-12-26) */
  topsOf(k: number) { const out = new Int16Array(CH * CH).fill(this.min - 1), c = this.chunks.get(k); let left = CH * CH; const rest = REST; for (let i = 0; i < left; i++) rest[i] = i; /* столбцы, где верх ещё не найден: их всё меньше, и слой проходим только по ним */
    if (c) for (const y of [...c.layers.keys()].sort((a, b) => b - a)) { if (y < this.min) break; const l = c.layers.get(y)!; let n = 0; for (let j = 0; j < left; j++) { const i = rest[j]; if (l[i]) out[i] = y; else rest[n++] = i; } if (!(left = n)) break; } return out; }
  maxY() { let m = this.min; for (const c of this.chunks.values()) for (const y of c.layers.keys()) if (y > m) m = y; return m; }
  // точные границы (exact) или по кускам — быстро на любом размере
  bounds(exact = true): number[] | null {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const c of this.chunks.values()) for (const [y, l] of c.layers) {
      if (y < lo[1]) lo[1] = y; if (y > hi[1]) hi[1] = y;
      if (!exact) { lo[0] = Math.min(lo[0], c.x * CH); lo[2] = Math.min(lo[2], c.z * CH); hi[0] = Math.max(hi[0], c.x * CH + CH - 1); hi[2] = Math.max(hi[2], c.z * CH + CH - 1); continue; }
      for (let i = 0; i < l.length; i++) if (l[i]) { const x = c.x * CH + (i & 63), z = c.z * CH + (i >> 6); if (x < lo[0]) lo[0] = x; if (x > hi[0]) hi[0] = x; if (z < lo[2]) lo[2] = z; if (z > hi[2]) hi[2] = z; }
    }
    return lo[1] === Infinity ? null : [...lo, ...hi];
  }

  // ─── ЗАПИСЬ ──────────────────────────────────────────────────────────────
  private rle(l: Uint16Array, map?: (v: number) => number) {
    const r: number[] = []; let prev = -1, run = 0;
    for (let i = 0; i < l.length; i++) { const v = map && l[i] ? map(l[i]) : l[i]; if (v === prev) run++; else { if (run) r.push(run, prev); prev = v; run = 1; } }
    r.push(run, prev); return r;
  }
  // кусок в номерах общей палитры (для записи по кускам; палитра только растёт — номера не меняются)
  chunkData(k: number) { const c = this.chunks.get(k); return c && [c.x, c.z, [...c.layers].map(([y, l]) => [y, this.rle(l)])] as Dump['c'][number]; }
  // весь мир со своей палитрой — одинаковый мир даёт одинаковую строку (сравнение «есть несохранённое?»)
  dump(): Dump {
    const map = new Map<number, number>(), pal = [''], m = (v: number) => { let r = map.get(v); if (r == null) { map.set(v, r = pal.length); pal.push(this.pal[v]); } return r; };
    const c = [...this.chunks].sort((a, b) => a[0] - b[0]).map(([, ch]) => [ch.x, ch.z, [...ch.layers].sort((a, b) => a[0] - b[0]).map(([y, l]) => [y, this.rle(l, m)])] as Dump['c'][number]);
    const d: Dump = { pal, c }; if (this.bio.size) d.v = [...this.bio].sort((a, b) => a[0] < b[0] ? -1 : 1); if (this.bioDef !== 'plains') d.vd = this.bioDef; if (this.zones.size) d.z = [...this.zones]; if (this.min || this.max !== 1023) d.h = [this.min, this.max];
    return d;
  }
  load(d: Dump) { // заменяет мир; '' в палитре — пусто
    this.clear(); [this.min, this.max] = d.h ?? [0, 1023]; const m = d.pal.map(s => this.id(s));
    for (const c of d.c) { this.decode(m, c); this.unsaved.add(ck(c[0], c[1])); }
    this.bio = new Map(d.v || []); this.bioDef = d.vd || 'plains'; this.bioVer++; this.zones = new Map(d.z || []);
  }
  private decode(m: number[], [cx, cz, ls]: Dump['c'][number]) {
    const { cnt } = this, num = new Int32Array(m.length), k = ck(cx, cz), st = this.store, buf = st ? (st.ready(ls.length + 300), null!) : roomFor(ls.length * CH * CH), first = !this.chunks.has(k); let c: Chunk | undefined, at = 0;
    const M = m.length <= 65536 && !ls.some(([, r]) => r.length > 8192) ? chunkMod(st) : null; if (M) { M.map.set(m); M.blank(m.length); if (this.rtCols) for (let q = 0; q < m.length; q++) M.rt[q] = this.rt(m[q]); else M.rt.fill(0, 0, m.length); } // слои раскладывает модуль (chunk.rs)
    if (M) for (const [y, r] of ls) {
      const l = st!.take(); M.runs.set(r); const n = M.decode(r.length, l.byteOffset); if (!n) { st!.back(l); continue; }
      if (!c && !(c = this.chunks.get(k))) this.chunks.set(k, c = this.born(blank(cx, cz)));
      lay(c, y, l); c.ln.set(y, n); this.size += n; if (this.rtCols) for (let q = 0; q < 16; q++) if (M.cols[q]) this.rtAdd(cx * CH + (q & 3) * 16, y, cz * CH + (q >> 2) * 16, M.cols[q]);
    } else for (const [y, r] of ls) {
      const l = st ? st.take() : buf.subarray(at, at + CH * CH); let i = 0, n = 0;
      for (let j = 0; j < r.length; j += 2) {
        const q = r[j + 1], v = m[q], len = r[j];
        if (v) { if (len < 32) for (let q = i, e = i + len; q < e; q++) l[q] = v; else l.fill(v, i, i + len); /* отрезки короткие, в куске их десятки тысяч: вызов fill дороже самой записи */ n += len; num[q] += len; if (this.rtCols && this.rt(v)) for (let q = i; q < i + len; q++) this.rtAdd(cx * CH + (q & 63), y, cz * CH + (q >> 6), 1); }
        i += len;
      }
      if (!n) { st?.back(l); continue; } at += CH * CH;
      if (!c && !(c = this.chunks.get(k))) this.chunks.set(k, c = this.born(blank(cx, cz)));
      lay(c, y, l); c.ln.set(y, n); this.size += n;
    }
    if (M) num.set(M.num.subarray(0, m.length)); for (let i = 0; i < num.length; i++) if (num[i]) cnt[m[i]] += num[i];
    if (!c) { if (!st) SPARE.push(buf); return; } this.touch(k); if (first) { c.sum = { n: c.n, ids: m, num }; if (!st) c.buf = buf; }
  }
  // подгрузка мира по кускам: кусок приходит «чистым» (не несохранённым); соседи пересобираются — их грани на стыке теперь закрыты
  /** бесконечный мир: пришедшие куски — у соседей пересобрать только край (render/chunks.ts), а не весь кусок */ came = new Set<number>();
  private around(k: number) { if (this.endless) return this.touch(k); const [x, z] = ckXZ(k); for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) this.touch(ck(x + dx, z + dz)); }
  putChunk(pal: string[], c: Dump['c'][number], area?: Area) { const k = ck(c[0], c[1]); this.lit?.reset(k); this.dropChunk(k); if (area) { this.areas.set(k, area); this.bioVer++; } this.decode(pal.map(s => this.id(s)), c); if (this.endless && !this.chunks.has(k)) this.chunks.set(k, this.born(blank(c[0], c[1]))); /* в Крае куски бывают пустыми, но они есть: там строят, и соседи их ждут */ this.around(k); if (this.endless) this.came.add(k); this.ver++; this.bulk++; }
  dropChunk(k: number) {
    const c = this.chunks.get(k); if (!c) return; this.lit?.reset(k);
    const { cnt } = this, { sum } = c; if (sum && sum.n === c.n) for (let i = 0; i < sum.ids.length; i++) { cnt[sum.ids[i]] -= sum.num[i]; this.size -= sum.num[i]; } else { const N = tally(this.store, c, this.pal.length); if (N) { for (let v = 1; v < this.pal.length; v++) if (N[v]) { cnt[v] -= N[v]; this.size -= N[v]; } } else for (const l of c.layers.values()) for (let i = 0; i < l.length;) { const v = l[i], from = i; while (++i < l.length && l[i] === v); if (v) { cnt[v] -= i - from; this.size -= i - from; } } } // подряд чаще всего одно и то же
    if (this.rtCols) for (let q = 0; q < 16; q++) this.rtCols.delete(this.col(c.x * CH + (q & 3) * 16, c.z * CH + (q >> 2) * 16)); // столбцы 16×16 — целиком этого куска
    if (c.buf && SPARE.length < 8) SPARE.push(c.buf); this.store?.drop(c); this.chunks.delete(k); this.hot = null; this.close.fill(null); this.areas.delete(k); this.around(k); this.ver++; this.bulk++;
  }
}
