// Запланированные тики (Э3, docs/core-plan.md) — как LevelTicks / LevelChunkTicks / ScheduledTick в игре (правила, не код):
// - у каждого участка 16×16 своя очередь, в ней порядок — время, приоритет, номер постановки;
// - в тик берутся все тики со временем ≤ текущего; участки сливаются по приоритету и номеру первого тика (время не сравнивается);
// - на клетку и тип один тик; замок снимается, когда тик взят на выполнение; за тик — не больше max, остальное — потом;
// - поставленное во время выполнения ждёт следующего тика (сбор — до выполнения).
// Тип — строка: имя блока ('repeater') или жидкости ('water', 'flowing_water').

export type Tick = { type: string, x: number, y: number, z: number, t: number, p: number, o: number }; // t — когда, p — приоритет −3…3, o — номер постановки
export type Saved = [string, number, number, number, number, number]; // тип, x, y, z, через сколько, приоритет
const DRAIN = (a: Tick, b: Tick) => a.t - b.t || a.p - b.p || a.o - b.o;
const INTRA = (a: Tick, b: Tick) => a.p - b.p || a.o - b.o;
const key = (type: string, x: number, y: number, z: number) => x + ',' + y + ',' + z + ',' + type;
const ck16 = (x: number, z: number) => ((x >> 4) + 65536) * 131072 + ((z >> 4) + 65536);

/** двоичная куча: наверху — наименьший по cmp */
class Heap<T> {
  a: T[] = []; cmp: (x: T, y: T) => number;
  constructor(cmp: (x: T, y: T) => number) { this.cmp = cmp; }
  get size() { return this.a.length; }
  peek(): T | undefined { return this.a[0]; }
  push(v: T) { const a = this.a; let i = a.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (this.cmp(a[i], a[p]) >= 0) break; [a[i], a[p]] = [a[p], a[i]]; i = p; } }
  pop(): T | undefined {
    const a = this.a, top = a[0], last = a.pop(); if (!a.length || last === undefined) return top;
    a[0] = last; let i = 0;
    for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && this.cmp(a[l], a[m]) < 0) m = l; if (r < a.length && this.cmp(a[r], a[m]) < 0) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; }
    return top;
  }
  removeIf(f: (v: T) => boolean) { const keep = this.a.filter(v => !f(v)); this.a = []; for (const v of keep) this.push(v); }
  clear() { this.a.length = 0; }
}

/** тики одного участка 16×16 (LevelChunkTicks) */
class ChunkTicks {
  q = new Heap<Tick>(DRAIN); per = new Set<string>(); k: number; onAdded: (c: ChunkTicks, t: Tick) => void;
  constructor(k: number, onAdded: (c: ChunkTicks, t: Tick) => void) { this.k = k; this.onAdded = onAdded; }
  peek() { return this.q.peek(); }
  poll() { const t = this.q.pop(); if (t) this.per.delete(key(t.type, t.x, t.y, t.z)); return t; }
  schedule(t: Tick) { const k = key(t.type, t.x, t.y, t.z); if (this.per.has(k)) return false; this.per.add(k); this.q.push(t); this.onAdded(this, t); return true; }
}

export class LevelTicks {
  /** участок за дальностью симуляции: его тики ждут (isPositionTickingWithEntitiesLoaded) */ far?: (x: number, z: number) => boolean;
  private all = new Map<number, ChunkTicks>();
  private next = new Map<number, number>(); // участок → время его первого тика
  private toTick = new Heap<ChunkTicks>((a, b) => INTRA(a.peek()!, b.peek()!));
  private toRun: Tick[] = []; private runAt = 0; private toRunSet: Set<string> | null = null;
  private onAdded = (c: ChunkTicks, t: Tick) => { if (t === c.peek()) this.next.set(c.k, t.t); };

  /** поставить тик (мир MF-Blocks весь загружен — очередь участка создаётся сама); false — такой уже стоит */
  schedule(t: Tick) {
    const k = ck16(t.x, t.z); let c = this.all.get(k); if (!c) this.all.set(k, c = new ChunkTicks(k, this.onAdded));
    return c.schedule(t);
  }
  /** стоит ли тик (взятый на выполнение в этот тик — уже не стоит) */
  has(x: number, y: number, z: number, type: string) { return !!this.all.get(ck16(x, z))?.per.has(key(type, x, y, z)); }
  /** выполнится ли в этот тик (ещё не выполнен) */
  willTickThisTick(x: number, y: number, z: number, type: string) {
    if (!this.toRunSet) { this.toRunSet = new Set(); for (let i = this.runAt; i < this.toRun.length; i++) { const t = this.toRun[i]; this.toRunSet.add(key(t.type, t.x, t.y, t.z)); } }
    return this.toRunSet.has(key(type, x, y, z));
  }
  count() { let n = 0; for (const c of this.all.values()) n += c.q.size; return n; }

  /** тик мира now: собрать (не больше max) и выполнить */
  tick(now: number, max: number, out: (x: number, y: number, z: number, type: string) => void) {
    this.collect(now, max);
    try {
      while (this.runAt < this.toRun.length) {
        const t = this.toRun[this.runAt++];
        this.toRunSet?.delete(key(t.type, t.x, t.y, t.z));
        out(t.x, t.y, t.z, t.type);
      }
    } finally { this.toRun.length = 0; this.runAt = 0; this.toTick.clear(); this.toRunSet = null; }
  }
  private collect(now: number, max: number) {
    // участки, у которых первый тик пора выполнить
    for (const [k, at] of this.next) {
      if (at > now || this.far?.(((k / 131072 | 0) - 65536) * 16, (k % 131072 - 65536) * 16)) continue;
      const c = this.all.get(k), head = c?.peek();
      if (!c || !head) this.next.delete(k);
      else if (head.t > now) this.next.set(k, head.t);
      else { this.next.delete(k); this.toTick.push(c); }
    }
    // сливаем: берём участок с лучшим первым тиком, из него — подряд, пока его следующий не хуже первого у следующего участка
    const more = () => this.toRun.length < max;
    let c: ChunkTicks | undefined;
    while (more() && (c = this.toTick.pop())) {
      this.toRun.push(c.poll()!);
      if (more()) {
        const best = this.toTick.peek()?.peek();
        for (;;) {
          if (!more()) break;
          const t = c.peek(); if (!t || t.t > now || (best && INTRA(t, best) > 0)) break;
          c.poll(); this.toRun.push(t);
        }
      }
      const n = c.peek();
      if (n) { if (n.t <= now && more()) this.toTick.push(c); else this.next.set(c.k, n.t); }
    }
    for (const r of this.toTick.a) this.next.set(r.k, r.peek()!.t); // не влезли в лимит — в следующий тик
  }

  /** для сохранения: задержка от now и приоритет, по номеру постановки (LevelChunkTicks.pack) */
  pack(now: number): Saved[] {
    const all: Tick[] = []; for (const c of this.all.values()) all.push(...c.q.a);
    return all.sort((a, b) => a.o - b.o).map(t => [t.type, t.x, t.y, t.z, t.t - now, t.p]);
  }
  /** загрузка: старые тики встают раньше новых (номера постановки отрицательные, LevelChunkTicks.unpack) */
  unpack(list: Saved[], now: number) { let o = -list.length; for (const [type, x, y, z, d, p] of list) this.schedule({ type, x, y, z, t: now + d, p, o: o++ }); }
  /** забрать тики участка 16×16: кусок мира засыпает (вернуть — unpack) */
  cut(x: number, z: number, now: number): Saved[] { const k = ck16(x, z), c = this.all.get(k); if (!c) return []; this.all.delete(k); this.next.delete(k); return c.q.a.sort((a, b) => a.o - b.o).map(t => [t.type, t.x, t.y, t.z, Math.max(1, t.t - now), t.p]); }
  /** убрать тики в коробке (LevelTicks.clearArea) */
  clearArea(a: number[], b: number[]) {
    const inside = (t: Tick) => t.x >= a[0] && t.x <= b[0] && t.y >= a[1] && t.y <= b[1] && t.z >= a[2] && t.z <= b[2];
    for (const c of this.all.values()) {
      const top = c.peek(); c.q.removeIf(t => { if (!inside(t)) return false; c.per.delete(key(t.type, t.x, t.y, t.z)); return true; });
      const nt = c.peek(); if (nt !== top) { if (nt) this.next.set(c.k, nt.t); else this.next.delete(c.k); }
    }
    this.toRun = this.toRun.filter((t, i) => i < this.runAt || !inside(t));
  }
  clear() { this.all.clear(); this.next.clear(); }
}
