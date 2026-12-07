// Редстоун — как в игре (код 26.3: SignalGetter, RedstoneWireBlock + DefaultRedstoneWireEvaluator, RedstoneTorchBlock,
// RedstoneWallTorchBlock, LeverBlock, ButtonBlock, RedstoneLampBlock, DiodeBlock, RepeaterBlock, ComparatorBlock, DoorBlock,
// TrapDoorBlock, FenceGateBlock, CopperBulbBlock). Сигнал 0…15; «сильный» (прямой) сигнал заряжает целый непрозрачный блок,
// и тот питает соседей. Изменился блок — соседи получают обновление (neighborChanged) сразу; задержки — тиками (20 в секунду):
// факел 2, повторитель 2·задержка, компаратор 2, лампа гаснет через 4, кнопка отжимается через 20 (каменная) или 30 (деревянная).
// Сам мир не знает о редстоуне: get/put — клетки мира, full — целая ли у блока форма столкновения (как isCollisionShapeFullBlock).
import { parse, str } from './blocks.ts';
import { faceFull, sturdyTop } from './shapes.ts';

type Dir = 'down' | 'up' | 'north' | 'south' | 'west' | 'east';
const D: Record<Dir, number[]> = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
const OPP: Record<Dir, Dir> = { down: 'up', up: 'down', north: 'south', south: 'north', west: 'east', east: 'west' };
const DIRS: Dir[] = ['down', 'up', 'north', 'south', 'west', 'east']; // Direction.values()
const HORIZ: Dir[] = ['north', 'east', 'south', 'west']; // Direction.Plane.HORIZONTAL
const CW: Record<string, Dir> = { north: 'east', east: 'south', south: 'west', west: 'north' }, CCW: Record<string, Dir> = { north: 'west', west: 'south', south: 'east', east: 'north' };
// не проводят сигнал, хоть и целые (Blocks: isRedstoneConductor(never)); проводят, хоть и не целые (always)
const NEVER = /_leaves$|^(glass|tinted_glass|ice|frosted_ice|glowstone|sea_lantern|beacon|observer|tnt|redstone_block|scaffolding|pointed_dripstone|powder_snow|bamboo|chorus_flower|firefly_bush|moving_piston|piston|sticky_piston|sulfur_spike)$|_stained_glass$|(^|_)copper_bulb$|(^|_)copper_grate$/;
const ALWAYS = /^(mud|soul_sand)$/;
const BUTTON_STONE = /^(stone|polished_blackstone)_button$/; // каменные — 20 тиков, деревянные — 30 (Blocks: new ButtonBlock(тип, тики))
const K = (x: number, y: number, z: number) => x + ',' + y + ',' + z, P = (k: string) => k.split(',').map(Number);

type Info = { n: string, p: Record<string, string> };
export class Redstone {
  time = 0;
  private sched = new Map<string, { t: number, pr: number, seq: number }>(); private seq = 0;
  private queue: string[] = []; private queued = new Set<string>();
  private changed = new Set<string>();
  private out = new Map<string, number>(); // выход компаратора (в игре — ComparatorBlockEntity)
  private toggles: { k: string, t: number }[] = []; // факел: частые переключения — перегорает (8 за 60 тиков)
  private wireOff = false; // RedstoneWireBlock.shouldSignal: провод, считая свою силу, не слушает другие провода
  private info = new Map<string, Info>();
  private get: (x: number, y: number, z: number) => string | undefined; private put: (x: number, y: number, z: number, s: string) => void; private full: (s: string) => boolean;
  constructor(get: (x: number, y: number, z: number) => string | undefined, put: (x: number, y: number, z: number, s: string) => void, full: (s: string) => boolean) { this.get = get; this.put = put; this.full = full; }

  private of(s: string | undefined): Info | null { if (!s) return null; let i = this.info.get(s); if (!i) { const q = parse(s); i = { n: q.name, p: q.props }; this.info.set(s, i); } return i; }
  private at(x: number, y: number, z: number, d?: Dir) { return d ? this.get(x + D[d][0], y + D[d][1], z + D[d][2]) : this.get(x, y, z); }
  private conductor(s: string | undefined) { const i = this.of(s); if (!i || NEVER.test(i.n)) return false; return ALWAYS.test(i.n) || this.full(s!); }
  private isDiode(i: Info | null) { return !!i && (i.n === 'repeater' || i.n === 'comparator'); }
  private source(i: Info | null) { // isSignalSource
    if (!i) return false; const n = i.n;
    return n === 'redstone_wire' ? !this.wireOff : n === 'redstone_torch' || n === 'redstone_wall_torch' || n === 'lever' || /_button$/.test(n) || n === 'redstone_block' || this.isDiode(i);
  }
  private attached(i: Info): Dir { return i.p.face === 'ceiling' ? 'down' : i.p.face === 'floor' ? 'up' : i.p.facing as Dir; } // FaceAttached…getConnectedDirection
  // state.getSignal: сила, которую блок даёт тому, кто смотрит на него в направлении dir
  private sig(i: Info | null, k: string, dir: Dir): number {
    if (!i) return 0; const n = i.n, p = i.p;
    if (n === 'redstone_wire') { if (this.wireOff || dir === 'down') return 0; const pw = +p.power || 0; if (!pw) return 0; return dir === 'up' || (p[OPP[dir]] ?? 'none') !== 'none' ? pw : 0; }
    if (n === 'redstone_torch') return p.lit === 'true' && dir !== 'up' ? 15 : 0;
    if (n === 'redstone_wall_torch') return p.lit === 'true' && p.facing !== dir ? 15 : 0;
    if (n === 'lever' || /_button$/.test(n)) return p.powered === 'true' ? 15 : 0;
    if (n === 'redstone_block') return 15;
    if (n === 'repeater') return p.powered === 'true' && p.facing === dir ? 15 : 0;
    if (n === 'comparator') return p.powered === 'true' && p.facing === dir ? this.out.get(k) ?? 0 : 0;
    return 0;
  }
  // state.getDirectSignal: сильный сигнал — заряжает блок, на который смотрит
  private direct(i: Info | null, k: string, dir: Dir): number {
    if (!i) return 0; const n = i.n;
    if (n === 'redstone_wire') return this.wireOff ? 0 : this.sig(i, k, dir);
    if (n === 'redstone_torch' || n === 'redstone_wall_torch') return dir === 'down' ? this.sig(i, k, dir) : 0;
    if (n === 'lever' || /_button$/.test(n)) return i.p.powered === 'true' && this.attached(i) === dir ? 15 : 0;
    if (this.isDiode(i)) return this.sig(i, k, dir);
    return 0;
  }
  // SignalGetter
  private signal(x: number, y: number, z: number, dir: Dir) { const s = this.get(x, y, z), i = this.of(s), v = this.sig(i, K(x, y, z), dir); return this.conductor(s) ? Math.max(v, this.directTo(x, y, z)) : v; }
  private directTo(x: number, y: number, z: number) { let r = 0; for (const d of DIRS) { const [a, b, c] = D[d]; r = Math.max(r, this.direct(this.of(this.get(x + a, y + b, z + c)), K(x + a, y + b, z + c), d)); if (r >= 15) break; } return r; }
  private hasSignal(x: number, y: number, z: number, dir: Dir) { return this.signal(x, y, z, dir) > 0; }
  private hasNeighborSignal(x: number, y: number, z: number) { for (const d of DIRS) { const [a, b, c] = D[d]; if (this.signal(x + a, y + b, z + c, d) > 0) return true; } return false; }
  private bestNeighbor(x: number, y: number, z: number) { let b = 0; for (const d of DIRS) { const [a, bb, c] = D[d], s = this.signal(x + a, y + bb, z + c, d); if (s >= 15) return 15; if (s > b) b = s; } return b; }
  private control(x: number, y: number, z: number, dir: Dir, diodes: boolean) { // getControlInputSignal: боковой вход повторителя / компаратора
    const s = this.get(x, y, z), i = this.of(s), k = K(x, y, z); if (!i) return 0;
    if (diodes) return this.isDiode(i) ? this.direct(i, k, dir) : 0;
    if (i.n === 'redstone_block') return 15;
    if (i.n === 'redstone_wire') return +i.p.power || 0;
    return this.source(i) ? this.direct(i, k, dir) : 0;
  }
  // ─── провод (DefaultRedstoneWireEvaluator)
  private wirePow(s: string | undefined) { const i = this.of(s); return i?.n === 'redstone_wire' ? +i.p.power || 0 : 0; }
  private wireTarget(x: number, y: number, z: number) {
    this.wireOff = true; const block = this.bestNeighbor(x, y, z); this.wireOff = false;
    if (block === 15) return 15;
    let w = 0; const above = this.get(x, y + 1, z);
    for (const d of HORIZ) {
      const [a, , c] = D[d], ns = this.get(x + a, y, z + c); w = Math.max(w, this.wirePow(ns));
      if (this.conductor(ns) && !this.conductor(above)) w = Math.max(w, this.wirePow(this.get(x + a, y + 1, z + c)));
      else if (!this.conductor(ns)) w = Math.max(w, this.wirePow(this.get(x + a, y - 1, z + c)));
    }
    return Math.max(block, w - 1);
  }
  // ─── повторитель и компаратор (DiodeBlock)
  private input(x: number, y: number, z: number, i: Info) { const f = i.p.facing as Dir, [a, b, c] = D[f], v = this.signal(x + a, y + b, z + c, f); return v >= 15 ? v : Math.max(v, this.wirePow(this.get(x + a, y + b, z + c))); }
  private alternate(x: number, y: number, z: number, i: Info) { const f = i.p.facing, cw = CW[f], ccw = CCW[f], diodes = i.n === 'repeater'; return Math.max(this.control(x + D[cw][0], y, z + D[cw][2], cw, diodes), this.control(x + D[ccw][0], y, z + D[ccw][2], ccw, diodes)); }
  private locked(x: number, y: number, z: number, i: Info) { return i.n === 'repeater' && this.alternate(x, y, z, i) > 0; }
  private shouldOn(x: number, y: number, z: number, i: Info) {
    const inp = this.input(x, y, z, i); if (i.n === 'repeater') return inp > 0;
    if (!inp) return false; const side = this.alternate(x, y, z, i); return inp > side || inp === side && i.p.mode === 'compare';
  }
  private cmpOut(x: number, y: number, z: number, i: Info) { const inp = this.input(x, y, z, i); if (!inp) return 0; const side = this.alternate(x, y, z, i); return side > inp ? 0 : i.p.mode === 'subtract' ? inp - side : inp; }
  private prioritize(x: number, y: number, z: number, i: Info) { const o = OPP[i.p.facing as Dir], s = this.of(this.at(x, y, z, o)); return this.isDiode(s) && s!.p.facing !== o; }

  // ─── мир
  private setState(x: number, y: number, z: number, i: Info, props: Record<string, string>) { const s = str(i.n, { ...i.p, ...props }); this.put(x, y, z, s); this.changed.add(K(x, y, z)); this.bump(x, y, z); }
  /** соседи соседей узнают о смене (updateNeighborsAt вокруг блока и вокруг того, что он заряжает) */
  private bump(x: number, y: number, z: number) {
    for (const d of [null, ...DIRS] as (Dir | null)[]) { const o = d ? D[d] : [0, 0, 0];
      for (const e of DIRS) { const k = K(x + o[0] + D[e][0], y + o[1] + D[e][1], z + o[2] + D[e][2]); if (!this.queued.has(k)) { this.queued.add(k); this.queue.push(k); } } }
  }
  private schedule(k: string, delay: number, pr = 0) { if (!this.sched.has(k)) this.sched.set(k, { t: this.time + delay, pr, seq: this.seq++ }); }
  private neighborChanged(k: string) {
    const [x, y, z] = P(k), s = this.get(x, y, z), i = this.of(s); if (!i) return; const n = i.n, p = i.p;
    if (n === 'redstone_wire') { const t = this.wireTarget(x, y, z); if (t !== (+p.power || 0) && this.get(x, y, z) === s) this.setState(x, y, z, i, { power: String(t) }); return; }
    if (n === 'redstone_torch' || n === 'redstone_wall_torch') { if ((p.lit === 'true') === this.torchIn(x, y, z, i)) this.schedule(k, 2); return; }
    if (n === 'redstone_lamp') { const lit = p.lit === 'true'; if (lit !== this.hasNeighborSignal(x, y, z)) { if (lit) this.schedule(k, 4); else this.setState(x, y, z, i, { lit: 'true' }); } return; }
    if (/_door$/.test(n)) {
      const oy = p.half === 'lower' ? 1 : -1, sg = this.hasNeighborSignal(x, y, z) || this.hasNeighborSignal(x, y + oy, z);
      if (sg !== (p.powered === 'true')) { const v = String(sg); this.setState(x, y, z, i, { powered: v, open: v }); const o = this.of(this.get(x, y + oy, z)); if (o?.n === n) this.setState(x, y + oy, z, o, { powered: v, open: v }); } // вторая половина — та же (updateShape)
      return;
    }
    if (/_trapdoor$/.test(n) || /_fence_gate$/.test(n)) { const sg = this.hasNeighborSignal(x, y, z); if (sg !== (p.powered === 'true')) this.setState(x, y, z, i, { powered: String(sg), open: String(sg) }); return; }
    if (/(^|_)copper_bulb$/.test(n)) { const sg = this.hasNeighborSignal(x, y, z); if (sg !== (p.powered === 'true')) this.setState(x, y, z, i, { powered: String(sg), ...(p.powered !== 'true' ? { lit: String(p.lit !== 'true') } : {}) }); return; } // включился сигнал — лампа переключается
    if (n === 'repeater') {
      const lk = this.locked(x, y, z, i); if (lk !== (p.locked === 'true')) { this.setState(x, y, z, i, { locked: String(lk) }); return; } // updateShape: боковой сигнал запирает
      if (lk) return;
      const on = p.powered === 'true'; if (on !== this.shouldOn(x, y, z, i)) this.schedule(k, (+p.delay || 1) * 2, this.prioritize(x, y, z, i) ? -3 : on ? -2 : -1);
      return;
    }
    if (n === 'comparator') { if (!this.sched.has(k) && (this.cmpOut(x, y, z, i) !== (this.out.get(k) ?? 0) || (p.powered === 'true') !== this.shouldOn(x, y, z, i))) this.schedule(k, 2, this.prioritize(x, y, z, i) ? -1 : 0); }
  }
  private torchIn(x: number, y: number, z: number, i: Info) { // факел гаснет, если заряжен блок, к которому он приделан
    if (i.n === 'redstone_torch') return this.hasSignal(x, y - 1, z, 'down');
    const o = OPP[i.p.facing as Dir]; return this.hasSignal(x + D[o][0], y + D[o][1], z + D[o][2], o);
  }
  private tickAt(k: string) {
    const [x, y, z] = P(k), i = this.of(this.get(x, y, z)); if (!i) return; const n = i.n, p = i.p;
    if (n === 'redstone_torch' || n === 'redstone_wall_torch') {
      const sg = this.torchIn(x, y, z, i);
      while (this.toggles.length && this.time - this.toggles[0].t > 60) this.toggles.shift();
      const often = (add: boolean) => { if (add) this.toggles.push({ k, t: this.time }); return this.toggles.filter(t => t.k === k).length >= 8; };
      if (p.lit === 'true') { if (sg) { this.setState(x, y, z, i, { lit: 'false' }); if (often(true)) this.schedule(k, 160); } } // перегорел — снова через 8 с
      else if (!sg && !often(false)) this.setState(x, y, z, i, { lit: 'true' });
    } else if (n === 'redstone_lamp') { if (p.lit === 'true' && !this.hasNeighborSignal(x, y, z)) this.setState(x, y, z, i, { lit: 'false' }); }
    else if (/_button$/.test(n)) { if (p.powered === 'true') this.setState(x, y, z, i, { powered: 'false' }); }
    else if (n === 'repeater') {
      if (this.locked(x, y, z, i)) return;
      const on = p.powered === 'true', should = this.shouldOn(x, y, z, i);
      if (on && !should) this.setState(x, y, z, i, { powered: 'false' });
      else if (!on) { this.setState(x, y, z, i, { powered: 'true' }); if (!should) this.schedule(k, (+p.delay || 1) * 2, -2); } // короткий импульс растягивается до задержки
    } else if (n === 'comparator') { // refreshOutputState
      const o = this.cmpOut(x, y, z, i), old = this.out.get(k) ?? 0; this.out.set(k, o);
      if (old !== o || p.mode === 'compare') {
        const should = this.shouldOn(x, y, z, i), on = p.powered === 'true';
        if (on !== should) this.setState(x, y, z, i, { powered: String(should) }); else { this.changed.add(k); this.bump(x, y, z); }
      }
    }
  }
  private drain() { // обновления соседей — пока не утихнет (провода сходятся быстро; предел — от зацикливания)
    for (let n = 0; this.queue.length && n < 400000; n++) { const k = this.queue.shift()!; this.queued.delete(k); this.neighborChanged(k); }
    this.queue.length = 0; this.queued.clear();
  }

  /** правка мира (игрок, вода, огонь): сами клетки и их соседи узнают о смене */
  touch(keys: Iterable<string>) {
    for (const k of keys) {
      const [x, y, z] = P(k), i = this.of(this.get(x, y, z));
      if (i && /_button$/.test(i.n) && i.p.powered === 'true') this.schedule(k, BUTTON_STONE.test(i.n) ? 20 : 30); // нажали — отожмётся сама
      if (i && i.n === 'repeater' || i?.n === 'comparator') this.out.delete(k);
      if (!this.queued.has(k)) { this.queued.add(k); this.queue.push(k); }
      this.bump(x, y, z);
    }
    this.drain();
  }
  /** есть ли запланированное (тики нужны, только пока что-то ждёт) */
  get busy() { return this.sched.size > 0; }
  /** тик игры: запланированное на этот тик — по приоритету, потом по порядку постановки */
  tick() {
    this.time++;
    const due = [...this.sched].filter(([, v]) => v.t <= this.time).sort((a, b) => a[1].t - b[1].t || a[1].pr - b[1].pr || a[1].seq - b[1].seq);
    for (const [k] of due) { this.sched.delete(k); this.tickAt(k); this.drain(); }
  }
  /** что поменялось с прошлого раза (перерисовать, сохранить) */
  take() { const c = [...this.changed]; this.changed.clear(); return c; }
  clear() { this.sched.clear(); this.out.clear(); this.toggles.length = 0; }
}

// ─── СОЕДИНЕНИЕ ПРОВОДА (RedstoneWireBlock: getConnectionState, getConnectingSide, updateShape) ─────────
// источники сигнала (isSignalSource): к ним провод тянется с любой стороны; повторитель — только вдоль своей оси, наблюдатель — только сзади
const SOURCE = /^(redstone_wire|redstone_torch|redstone_wall_torch|lever|[a-z_]+_button|[a-z_]+_pressure_plate|redstone_block|comparator|repeater|observer|target|daylight_detector|tripwire_hook|trapped_chest|detector_rail|lightning_rod|(waxed_)?((exposed|weathered|oxidized)_)?lightning_rod|lectern|sculk_sensor|calibrated_sculk_sensor)$/;
/** провод тянется к блоку s (направление — от провода к нему; null — сверху или снизу: тогда только к проводу) */
function wireTo(s: string | undefined, dir: Dir | null) {
  if (!s) return false; const { name: n, props: p } = parse(s);
  if (n === 'redstone_wire') return true;
  if (!dir || !SOURCE.test(n)) return false;
  if (n === 'repeater') return p.facing === dir || p.facing === OPP[dir];
  if (n === 'observer') return p.facing === dir;
  return true;
}
const conductorOf = (s: string | undefined, full: (s: string) => boolean) => { if (!s) return false; const n = parse(s).name; if (NEVER.test(n)) return false; return ALWAYS.test(n) || full(s); };
/** провод в клетке: стороны north/east/south/west — none / side / up. get(dx,dy,dz) — соседи; placed — провод только что поставили */
export function wireState(state: string, get: (dx: number, dy: number, dz: number) => string | undefined, full: (s: string) => boolean, placed: boolean) {
  const { name, props } = parse(state); if (name !== 'redstone_wire') return state;
  const canUp = !conductorOf(get(0, 1, 0), full);
  const side = (d: Dir): string => {
    const [a, , c] = D[d], rel = get(a, 0, c);
    if (canUp) { // провод на соседнем блоке выше: по стене вверх
      const placeable = !!rel && (/_trapdoor$/.test(parse(rel).name) || sturdyTop(rel) || parse(rel).name === 'hopper');
      if (placeable && wireTo(get(a, 1, c), null)) return faceFull(rel, OPP[d]) ? 'up' : 'side';
    }
    return !wireTo(rel, d) && (conductorOf(rel, full) || !wireTo(get(a, -1, c), null)) ? 'none' : 'side';
  };
  const old = HORIZ.map(d => props[d] && props[d] !== 'none'), dot = (v: boolean[]) => !v.some(Boolean), cross = (v: boolean[]) => v.every(Boolean);
  const now: Record<string, string> = {}; for (const d of HORIZ) now[d] = side(d);
  const con = HORIZ.map(d => now[d] !== 'none');
  if (!placed && dot(old) && dot(con)) return str(name, { ...props, ...now }); // точка остаётся точкой
  if (!placed && !cross(old) && con.every((v, i) => v === old[i])) return str(name, { ...props, ...now }); // связи те же — только вверх/вбок
  // getConnectionState: одна связь (или ни одной) — линия через клетку: нет north/south — east и west «вбок», и наоборот
  const ns = !(now.north !== 'none') && !(now.south !== 'none'), ew = !(now.east !== 'none') && !(now.west !== 'none');
  if (ns) { if (now.west === 'none') now.west = 'side'; if (now.east === 'none') now.east = 'side'; }
  if (ew) { if (now.north === 'none') now.north = 'side'; if (now.south === 'none') now.south = 'side'; }
  return str(name, { ...props, ...now });
}
