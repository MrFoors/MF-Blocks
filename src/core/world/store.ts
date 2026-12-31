// Слои кусков мира ядра — в памяти WebAssembly: JS читает и пишет их как обычные Uint16Array, а модули на Rust видят тот же мир без копий.
// Память — ячейками по 8 КБ (слой 64×64). У куска ещё ячейка-оглавление: где лежит слой каждой высоты (0 — слоя нет). Кусок по координатам — в DIR: x, z, оглавление
export const PAGE = 65536, CELL = 8192, SIDE = 64; /** ниже — память самих модулей */ export const BASE = 16 << 20;
/** после DIR — счётчики правок World.revs */ const REVS = BASE + SIDE * SIDE * 16, CELLS = REVS + 65536;
type Homed = { x: number, z: number, layers: Map<number, Uint16Array>, a: (Uint16Array | null)[], /** оглавление */ toc?: number };
export class Store {
  memory: WebAssembly.Memory; u32!: Uint32Array; i32!: Int32Array; free: number[] = []; end = BASE; /** перед ростом и после: память переезжает, старые массивы пустеют */ moved: (() => void)[] = []; grown = 0; /** два куска на одном месте DIR (мир шире 4096 блоков) — модулям его не читать, до загрузки другого */ clash = 0;
  readonly dir = BASE; private chunks: () => Iterable<Homed>; constructor(chunks: () => Iterable<Homed>, mb = 512) { this.chunks = chunks; /* с запасом на всю дальность (32 чанка): место, куда не писали, система не выдаёт — оно ничего не стоит, а рост заводит заново ссылки на все слои, до 50 мс за раз. Не дали столько — как получится */ let m: WebAssembly.Memory | null = null; for (; !m; mb /= 2) try { m = new WebAssembly.Memory({ initial: mb * 16, maximum: 65536 }); } catch (e) { if (mb <= 48) throw e; mb = Math.max(mb, 96); } this.memory = m; this.look(); this.end = CELLS; for (let i = 0; i < SIDE * SIDE; i++) this.u32[(BASE >> 2) + i * 4 + 2] = 0; }
  private look() { this.u32 = new Uint32Array(this.memory.buffer); this.i32 = new Int32Array(this.memory.buffer); }
  /** заранее, пока никто не держит массивов: n ячеек без роста */
  ready(n: number) { const have = this.free.length + Math.floor((this.memory.buffer.byteLength - this.end) / CELL); if (have < n) this.grow(Math.max(n - have, this.memory.buffer.byteLength / CELL >> 2)); }
  private grow(cells: number) { this.memory.grow(Math.ceil(cells * CELL / PAGE)); this.look(); this.grown++; for (const c of this.chunks()) if (c.toc) for (const y of c.layers.keys()) { const l = new Uint16Array(this.memory.buffer, this.u32[(c.toc >>> 2) + y + 64], 4096); c.layers.set(y, l); if (y >= -64) c.a[y + 64] = l; } for (const f of this.moved) f(); }
  get revs() { return new Uint32Array(this.memory.buffer, REVS, 16384); }
  private cell() { const p = this.free.pop(); if (p) return p; if (this.end + CELL > this.memory.buffer.byteLength) this.grow(this.memory.buffer.byteLength / CELL >> 2); const e = this.end; this.end += CELL; return e; }
  /** пустой слой */ take() { const p = this.cell(), l = new Uint16Array(this.memory.buffer, p, 4096); l.fill(0); return l; }
  back(l: Uint16Array) { this.free.push(l.byteOffset); }
  /** верхи столбцов куска — тоже сюда: модуль читает их сам */ tops(y: Int16Array) { const l = this.take(), t = new Int16Array(this.memory.buffer, l.byteOffset, 4096); t.set(y); return t; }
  private seat(c: Homed) { return (this.dir >> 2) + ((c.x & SIDE - 1) * SIDE + (c.z & SIDE - 1)) * 4; }
  add(c: Homed) { const t = this.take(); c.toc = t.byteOffset; const i = this.seat(c); if (this.u32[i + 2]) this.clash++; this.i32[i] = c.x; this.i32[i + 1] = c.z; this.u32[i + 2] = c.toc; }
  /** слой куска сменился: прежний — в запас */
  put(c: Homed, y: number, l: Uint16Array | null) { const i = (c.toc! >>> 2) + y + 64, was = this.u32[i]; if (was && was !== l?.byteOffset) this.free.push(was); this.u32[i] = l ? l.byteOffset : 0; }
  drop(c: Homed) { for (const l of c.layers.values()) this.back(l); this.free.push(c.toc!); const i = this.seat(c); if (this.u32[i + 2] === c.toc) this.u32[i + 2] = 0; c.toc = 0; }
}
