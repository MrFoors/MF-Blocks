// Мир блоков: куски 64×64 (по x,z), в куске — слои по высоте, слой — Uint16Array(64×64) номеров из палитры.
// Миллионы блоков (мир, заполненный внутри) — это несколько МБ, а не сотни МБ строк в Map.
// Снаружи — как Map<'x,y,z', состояние>: get/set/delete/has/keys/…, чтобы правки постройки остались простыми.

export const CH = 64;
const ck = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
const K = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
type Chunk = { x: number, z: number, layers: Map<number, Uint16Array>, ln: Map<number, number> }; // ln — блоков в слое (пустой слой удаляется)
export type Dump = { pal: string[], c: [number, number, [number, number[]][]][] }; // палитра; [cx, cz, [y, RLE: длина, номер, …][]]

export class World {
  pal: string[] = ['']; cnt: number[] = [0]; private pid = new Map<string, number>();
  chunks = new Map<number, Chunk>(); size = 0; ver = 0;
  touched = new Set<number>(); unsaved = new Set<number>(); // куски для пересборки / для записи

  id(s: string) { if (!s) return 0; let i = this.pid.get(s); if (i == null) { this.pid.set(s, i = this.pal.length); this.pal.push(s); this.cnt.push(0); } return i; }
  idAt(x: number, y: number, z: number) { const l = this.chunks.get(ck(x >> 6, z >> 6))?.layers.get(y); return l ? l[(z & 63) << 6 | (x & 63)] : 0; }
  at(x: number, y: number, z: number) { return this.pal[this.idAt(x, y, z)] || undefined; }
  setId(x: number, y: number, z: number, v: number) {
    const cx = x >> 6, cz = z >> 6, k = ck(cx, cz); let c = this.chunks.get(k);
    if (!c) { if (!v) return; this.chunks.set(k, c = { x: cx, z: cz, layers: new Map(), ln: new Map() }); }
    let l = c.layers.get(y); if (!l) { if (!v) return; c.layers.set(y, l = new Uint16Array(CH * CH)); c.ln.set(y, 0); }
    const i = (z & 63) << 6 | (x & 63), o = l[i]; if (o === v) return;
    l[i] = v; this.cnt[o]--; this.cnt[v]++;
    if (!o) { this.size++; c.ln.set(y, c.ln.get(y) + 1); }
    else if (!v) { this.size--; const n = c.ln.get(y) - 1; if (n) c.ln.set(y, n); else { c.layers.delete(y); c.ln.delete(y); } }
    this.ver++; this.touched.add(k); this.unsaved.add(k);
    // грань на краю куска видна (или нет) соседнему куску — его тоже пересобираем
    if ((x & 63) === 0) this.touched.add(ck(cx - 1, cz)); else if ((x & 63) === 63) this.touched.add(ck(cx + 1, cz));
    if ((z & 63) === 0) this.touched.add(ck(cx, cz - 1)); else if ((z & 63) === 63) this.touched.add(ck(cx, cz + 1));
  }
  // как у Map
  get(k: string) { const [x, y, z] = k.split(',').map(Number); return this.at(x, y, z); }
  has(k: string) { return !!this.get(k); }
  set(k: string, v: string) { const [x, y, z] = k.split(',').map(Number); this.setId(x, y, z, this.id(v)); return this; }
  delete(k: string) { const [x, y, z] = k.split(',').map(Number), had = !!this.idAt(x, y, z); this.setId(x, y, z, 0); return had; }
  *entries(): Generator<[string, string]> { for (const c of this.chunks.values()) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (l[i]) yield [K(c.x * CH + (i & 63), y, c.z * CH + (i >> 6)), this.pal[l[i]]]; }
  *keys() { for (const [k] of this.entries()) yield k; }
  [Symbol.iterator]() { return this.entries(); }
  states() { return this.pal.filter((s, i) => i && this.cnt[i] > 0); }
  clear() { for (const k of this.chunks.keys()) { this.touched.add(k); this.unsaved.add(k); } this.chunks.clear(); this.size = 0; this.cnt.fill(0); this.ver++; }

  // ключи в коробке — только по кускам и слоям, которые в неё попадают
  *keysIn(a: number[], b: number[]) {
    for (const c of this.chunks.values()) {
      const x0 = Math.max(a[0], c.x * CH), x1 = Math.min(b[0], c.x * CH + CH - 1), z0 = Math.max(a[2], c.z * CH), z1 = Math.min(b[2], c.z * CH + CH - 1);
      if (x0 > x1 || z0 > z1) continue;
      for (const [y, l] of c.layers) if (y >= a[1] && y <= b[1]) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (l[(z & 63) << 6 | (x & 63)]) yield K(x, y, z);
    }
  }
  top(x: number, z: number) { const c = this.chunks.get(ck(x >> 6, z >> 6)); let t = -1; if (c) for (const [y, l] of c.layers) if (y > t && l[(z & 63) << 6 | (x & 63)]) t = y; return t; }
  maxY() { let m = 0; for (const c of this.chunks.values()) for (const y of c.layers.keys()) if (y > m) m = y; return m; }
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
    return { pal, c };
  }
  load(d: Dump) { // заменяет мир; '' в палитре — пусто
    this.clear(); const m = d.pal.map(s => this.id(s));
    for (const [cx, cz, ls] of d.c) for (const [y, r] of ls) {
      const l = new Uint16Array(CH * CH); let i = 0, n = 0;
      for (let j = 0; j < r.length; j += 2) { const v = m[r[j + 1]]; if (v) { l.fill(v, i, i + r[j]); n += r[j]; this.cnt[v] += r[j]; } i += r[j]; }
      if (!n) continue;
      const k = ck(cx, cz); let c = this.chunks.get(k); if (!c) this.chunks.set(k, c = { x: cx, z: cz, layers: new Map(), ln: new Map() });
      c.layers.set(y, l); c.ln.set(y, n); this.size += n; this.touched.add(k); this.unsaved.add(k);
    }
  }
}

// самопроверка: node src/world.ts
if (typeof process !== 'undefined' && process.argv[1]?.endsWith('world.ts')) {
  const ok = (c: any, m: string) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
  const w = new World();
  w.set('0,0,0', 'stone'); w.set('-1,5,-70', 'dirt'); w.set('63,2,64', 'stone'); w.set('0,0,0', 'grass');
  ok(w.size === 3 && w.get('-1,5,-70') === 'dirt' && w.get('0,0,0') === 'grass' && !w.has('1,0,0'), 'get/set');
  ok(w.touched.has((-1 + 32768) * 65536 + (1 + 32768)) === false && w.touched.has((1 + 32768) * 65536 + (1 + 32768)), 'сосед по краю');
  ok(JSON.stringify(w.bounds()) === '[-1,0,-70,63,5,64]', 'bounds ' + w.bounds());
  ok([...w.keysIn([-5, 0, -80], [0, 9, 0])].sort().join() === '-1,5,-70,0,0,0', 'keysIn');
  const d = JSON.stringify(w.dump()), w2 = new World(); w2.id('lava'); w2.load(JSON.parse(d));
  ok(JSON.stringify(w2.dump()) === d && w2.size === 3 && w2.states().sort().join() === 'dirt,grass,stone', 'dump/load');
  w.delete('-1,5,-70'); ok(w.size === 2 && w.maxY() === 2 && w.top(63, 64) === 2, 'delete');
  console.log('world ok');
}
