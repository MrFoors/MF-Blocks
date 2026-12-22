// Редстоун — как в игре (код 26.3: SignalGetter, RedstoneWireBlock + DefaultRedstoneWireEvaluator, RedstoneTorchBlock,
// RedstoneWallTorchBlock, LeverBlock, ButtonBlock, RedstoneLampBlock, DiodeBlock, RepeaterBlock, ComparatorBlock, DoorBlock,
// TrapDoorBlock, FenceGateBlock, CopperBulbBlock). Сигнал 0…15; «сильный» (прямой) сигнал заряжает целый непрозрачный блок,
// и тот питает соседей. Изменился блок — соседи получают обновление (neighborChanged) сразу; задержки — тиками (20 в секунду):
// факел 2, повторитель 2·задержка, компаратор 2, лампа гаснет через 4, кнопка отжимается через 20 (каменная) или 30 (деревянная).
// Сам мир не знает о редстоуне: get/put — клетки мира, full — целая ли у блока форма столкновения (как isCollisionShapeFullBlock).
import { CHESTS, chestPartner, containerSignal, slotsOf, type Container } from './containers.ts';
import { parse, str } from './blocks.ts';
import { faceFull, sturdyTop } from './shapes.ts';
import { pushReaction, hasEntity } from './push.ts';
import { SONGS } from './gen/items.ts';
import { railLinks, switchRail } from './rails.ts';
import { info, FLAG } from './game.ts';
/** FarmBlock.canSurvive: сверху не твёрдое, или калитка, или движущийся блок */
const farmOk = (s: string | undefined) => !s || !((info(s)?.flags ?? 0) & FLAG.solid) || /^minecraft:(\w+_fence_gate|moving_piston)\[/.test(s);

type Dir = 'down' | 'up' | 'north' | 'south' | 'west' | 'east';
const D: Record<Dir, number[]> = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
const OPP: Record<Dir, Dir> = { down: 'up', up: 'down', north: 'south', south: 'north', west: 'east', east: 'west' };
const DIRS: Dir[] = ['down', 'up', 'north', 'south', 'west', 'east']; // Direction.values()
const SHAPE_ORDER: Dir[] = ['west', 'east', 'north', 'south', 'down', 'up']; // BlockBehaviour.UPDATE_SHAPE_ORDER
const AXIS: Record<Dir, string> = { down: 'y', up: 'y', north: 'z', south: 'z', west: 'x', east: 'x' };
const HORIZ: Dir[] = ['north', 'east', 'south', 'west']; // Direction.Plane.HORIZONTAL
const CW: Record<string, Dir> = { north: 'east', east: 'south', south: 'west', west: 'north' }, CCW: Record<string, Dir> = { north: 'west', west: 'south', south: 'east', east: 'north' };
// не проводят сигнал, хоть и целые (Blocks: isRedstoneConductor(never)); проводят, хоть и не целые (always)
const NEVER = /_leaves$|^(glass|tinted_glass|ice|frosted_ice|glowstone|sea_lantern|beacon|observer|tnt|redstone_block|scaffolding|pointed_dripstone|powder_snow|bamboo|chorus_flower|firefly_bush|moving_piston|piston|sticky_piston|sulfur_spike)$|_stained_glass$|(^|_)copper_bulb$|(^|_)copper_grate$/;
const ALWAYS = /^(mud|soul_sand)$/;
/** форма кнопки (ButtonBlock.makeShapes): 6×4 пикселя, толщина 2 (нажата — 1); на стене — у грани напротив facing, на полу/потолке — длинной стороной по facing */
function buttonBox(x: number, y: number, z: number, p: Record<string, string>) {
  const t = (p.powered === 'true' ? 1 : 2) / 16, ns = p.facing === 'north' || p.facing === 'south', a = 5 / 16, b = 11 / 16, c = 6 / 16, d = 10 / 16;
  if (p.face === 'floor' || p.face === 'ceiling') { const y0 = p.face === 'floor' ? 0 : 1 - t; return ns ? [x + a, y + y0, z + c, x + b, y + y0 + t, z + d] : [x + c, y + y0, z + a, x + d, y + y0 + t, z + b]; }
  const f = p.facing; return f === 'north' ? [x + a, y + c, z + 1 - t, x + b, y + d, z + 1] : f === 'south' ? [x + a, y + c, z, x + b, y + d, z + t]
    : f === 'west' ? [x + 1 - t, y + c, z + a, x + 1, y + d, z + b] : [x, y + c, z + a, x + t, y + d, z + b];
}
const BUTTON_STONE = /^(stone|polished_blackstone)_button$/; // каменные — 20 тиков, деревянные — 30 (Blocks: new ButtonBlock(тип, тики))
const K = (x: number, y: number, z: number) => x + ',' + y + ',' + z, P = (k: string) => k.split(',').map(Number);

type Info = { n: string, p: Record<string, string> };
// движущийся блок: что приедет (moved), куда толкает поршень (dir — FACING поршня), выдвигается ли, это ли сама голова или основание (source)
type Moving = { view: string, moved: string, dir: Dir, extending: boolean, source: boolean, progress: number, progressO: number, last: number };
const QUIET2 = /^redstone_lamp$|_door$|_trapdoor$|_fence_gate$/;
// запись стопки оповещений: одна клетка (level.neighborChanged) или 6 соседей клетки, кроме skip (updateNeighborsAt / …ExceptFromFacing)
type Upd = ({ one: string } | { sh: string, i: number } | { x: number, y: number, z: number, skip: Dir | null, i: number }) & { src?: string };
const UPDATE_ORDER: Dir[] = ['west', 'east', 'down', 'up', 'north', 'south']; // NeighborUpdater.UPDATE_ORDER
/** порядок обхода HashSet<BlockPos> в игре (провод: updatePowerStrength оповещает клетку и 6 соседей из HashSet): ёмкость 16,
 *  корзина = (hash ^ hash >>> 16) & 15, hash = (y + z·31)·31 + x (Vec3i.hashCode); в одной корзине — в порядке добавления */
function hashOrder(pts: number[][]) {
  const idx = (p: number[]) => { const h = (Math.imul((p[1] + Math.imul(p[2], 31)) | 0, 31) + p[0]) | 0; return (h ^ (h >>> 16)) & 15; };
  return pts.map((p, n) => [idx(p), n, p] as [number, number, number[]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(e => e[2]);
}
type Ev = { k: string, n: string, type: number }; // blockEvent поршня: 0 — выдвинуть, 1 — втянуть, 2 — втянуть, бросив блок (короткий импульс)
export class Redstone {
  time = 0;
  private sched = new Map<string, { t: number, pr: number, seq: number }>(); private seq = 0;
  // оповещения соседей — стопка, как CollectingNeighborUpdater в игре: что добавилось во время шага, выполняется раньше следующего
  // шага (вглубь); «оповестить 6 соседей» — по одному за шаг, в порядке UPDATE_ORDER. Оповещения выполняются сразу, как в игре
  private stk: Upd[] = []; private added: Upd[] = []; private running = false; private chained = 0;
  private changed = new Set<string>();
  private out = new Map<string, number>(); // выход компаратора (в игре — ComparatorBlockEntity)
  private toggles: { k: string, t: number }[] = []; // факел: частые переключения — перегорает (8 за 60 тиков)
  private wireOff = false; // RedstoneWireBlock.shouldSignal: провод, считая свою силу, не слушает другие провода
  private info = new Map<string, Info>();
  private get: (x: number, y: number, z: number) => string | undefined; private put: (x: number, y: number, z: number, s: string | null) => void; private full: (s: string) => boolean;
  // поршни: блоки в пути (в игре — moving_piston с PistonMovingBlockEntity); мир уже показывает, куда они едут, а редстоун видит «движущийся блок»
  private moving = new Map<string, Moving>();
  /** что в клетке видит логика, пока блок едет (moving_piston, как в мире игры); не едет — undefined. Мир редактора уже показывает блок на месте */
  viewAt(k: string) { return this.moving.get(k)?.view; }
  /** движущийся блок в клетке (для столкновений сущностей): прогресс — каким его видят сущности в этом тике */
  get anyMoving() { return this.moving.size > 0; }
  movingAt(k: string) { const m = this.moving.get(k); return m && { moved: m.moved, dir: m.dir, extending: m.extending, source: m.source, p: m.progressO }; }
  /** журнал как у записи игры (тики, планирование, события блоков) — для сверки порядка */
  trace?: (e: (string | number)[]) => void;
  /** форма блока со связями (стена, забор…) от соседей — считает ядро */
  onConnect?: (k: string, s: string) => string;
  /** соседу сменили форму: ядро проверяет опору (растение, факел…); сломалось — true */
  onShapeSupport?: (k: string, s: string) => boolean;
  /** шаг движущегося блока (moveCollidedEntities): ядро толкает сущности */
  onPush?: (k: string, moved: string, dir: Dir, extending: boolean, source: boolean, p: number, np: number) => void;
  private events: Ev[] = []; private evKeys = new Set<string>(); private inTicks = false;
  /** данные клетки (блок-сущность: предметы контейнера) — Core.bes */
  data: (x: number, y: number, z: number) => unknown = () => undefined;
  constructor(get: (x: number, y: number, z: number) => string | undefined, put: (x: number, y: number, z: number, s: string | null) => void, full: (s: string) => boolean) {
    this.get = (x, y, z) => { if (this.moving.size) { const m = this.moving.get(K(x, y, z)); if (m) return m.view; } return get(x, y, z); };
    this.put = put; this.full = full;
  }

  private of(s: string | undefined): Info | null { if (!s) return null; let i = this.info.get(s); if (!i) { const q = parse(s); i = { n: q.name, p: q.props }; this.info.set(s, i); } return i; }
  private at(x: number, y: number, z: number, d?: Dir) { return d ? this.get(x + D[d][0], y + D[d][1], z + D[d][2]) : this.get(x, y, z); }
  private condC = new Map<string, boolean>(); // проводит ли состояние сигнал — по состоянию один раз (горячее место проводов)
  /** isRedstoneConductor в клетке (вагонетка на рельсе с питанием) */
  conductorAt(x: number, y: number, z: number) { return this.conductor(this.get(x, y, z)); }
  private conductor(s: string | undefined) { if (!s) return false; let v = this.condC.get(s); if (v === undefined) { const i = this.of(s)!; v = !NEVER.test(i.n) && (ALWAYS.test(i.n) || this.full(s)); this.condC.set(s, v); } return v; }
  private isDiode(i: Info | null) { return !!i && (i.n === 'repeater' || i.n === 'comparator'); }
  private source(i: Info | null) { // isSignalSource
    if (!i) return false; const n = i.n;
    return n === 'redstone_wire' ? !this.wireOff : n === 'redstone_torch' || n === 'redstone_wall_torch' || n === 'lever' || /_button$/.test(n) || n === 'redstone_block' || n === 'observer' || n === 'target' || n === 'jukebox' || this.isDiode(i);
  }
  private attached(i: Info): Dir { return i.p.face === 'ceiling' ? 'down' : i.p.face === 'floor' ? 'up' : i.p.facing as Dir; } // FaceAttached…getConnectedDirection
  // state.getSignal: сила, которую блок даёт тому, кто смотрит на него в направлении dir
  private sig(i: Info | null, k: string, dir: Dir): number {
    if (!i) return 0; const n = i.n, p = i.p;
    if (n === 'redstone_wire') { if (this.wireOff || dir === 'down') return 0; const pw = +p.power || 0; if (!pw) return 0; if (dir === 'up') return pw;
      // RedstoneWireBlock.getSignal: стороны — getConnectionState по миру сейчас, а не из состояния (соседа увёз поршень — провод уже «смотрит» иначе: дюп TNT)
      const [X, Y, Z] = P(k), live = this.of(wireConn(p.power, HORIZ.every(h => (p[h] ?? 'none') === 'none'), (a, b, c) => this.get(X + a, Y + b, Z + c), this.full))!;
      return (live.p[OPP[dir]] ?? 'none') !== 'none' ? pw : 0; }
    if (n === 'redstone_torch') return p.lit === 'true' && dir !== 'up' ? 15 : 0;
    if (n === 'redstone_wall_torch') return p.lit === 'true' && p.facing !== dir ? 15 : 0;
    if (n === 'lever' || /_button$/.test(n)) return p.powered === 'true' ? 15 : 0;
    if (n === 'redstone_block') return 15;
    if (n === 'tripwire_hook') return p.powered === 'true' ? 15 : 0;
    if (n === 'observer') return p.powered === 'true' && p.facing === dir ? 15 : 0; // ObserverBlock: выход — сзади
    if (n === 'repeater') return p.powered === 'true' && p.facing === dir ? 15 : 0;
    if (n === 'comparator') return p.powered === 'true' && p.facing === dir ? this.outOf(k) : 0;
    if (n === 'target') return +p.power || 0; // TargetBlock.getSignal: слабый, во все стороны
    if (n === 'jukebox') return this.playing(k) ? 15 : 0; // JukeboxBlock.ownSignal: играет — 15 во все стороны (слабый)
    if (PLATE.test(n)) return plateSignal(p); // нажимная плита: во все стороны
    if (n === 'detector_rail') return p.powered === 'true' ? 15 : 0; // DetectorRailBlock.ownSignal
    return 0;
  }
  // state.getDirectSignal: сильный сигнал — заряжает блок, на который смотрит
  private direct(i: Info | null, k: string, dir: Dir): number {
    if (!i) return 0; const n = i.n;
    if (n === 'redstone_wire') return this.wireOff ? 0 : this.sig(i, k, dir);
    if (n === 'redstone_torch' || n === 'redstone_wall_torch') return dir === 'down' ? this.sig(i, k, dir) : 0;
    if (n === 'lever' || /_button$/.test(n)) return i.p.powered === 'true' && this.attached(i) === dir ? 15 : 0;
    if (this.isDiode(i) || n === 'observer') return this.sig(i, k, dir);
    if (n === 'tripwire_hook') return i.p.powered === 'true' && i.p.facing === dir ? 15 : 0; // сильный — в блок, на котором висит
    if (PLATE.test(n)) return dir === 'up' ? plateSignal(i.p) : 0; // плита: сильный — в блок под ней
    if (n === 'detector_rail') return dir === 'up' && i.p.powered === 'true' ? 15 : 0; // нажимной рельс — тоже
    return 0;
  }
  // SignalGetter
  private signal(x: number, y: number, z: number, dir: Dir) { const s = this.get(x, y, z), i = this.of(s), v = this.sig(i, K(x, y, z), dir); return this.conductor(s) ? Math.max(v, this.directTo(x, y, z)) : v; }
  private directTo(x: number, y: number, z: number) { let r = 0; for (const d of DIRS) { const [a, b, c] = D[d]; r = Math.max(r, this.direct(this.of(this.get(x + a, y + b, z + c)), K(x + a, y + b, z + c), d)); if (r >= 15) break; } return r; }
  private hasSignal(x: number, y: number, z: number, dir: Dir) { return this.signal(x, y, z, dir) > 0; }
  hasNeighborSignal(x: number, y: number, z: number) { for (const d of DIRS) { const [a, b, c] = D[d]; if (this.signal(x + a, y + b, z + c, d) > 0) return true; } return false; }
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
  /** ComparatorBlock.getInputSignal: блок сзади со «счётом» (лампа, торт, компостер…) — его число; проводящий блок — число блока за ним */
  private cmpIn(x: number, y: number, z: number, i: Info) {
    let r = this.input(x, y, z, i); const f = i.p.facing as Dir, [a, b, c] = D[f], an = this.analog(x + a, y + b, z + c, f);
    if (an !== null) return an;
    if (r < 15 && this.conductor(this.get(x + a, y + b, z + c))) { const v = this.analog(x + 2 * a, y + 2 * b, z + 2 * c, f); if (v !== null) r = v; }
    return r;
  }
  private shouldOn(x: number, y: number, z: number, i: Info) {
    const inp = i.n === 'comparator' ? this.cmpIn(x, y, z, i) : this.input(x, y, z, i); if (i.n === 'repeater') return inp > 0;
    if (!inp) return false; const side = this.alternate(x, y, z, i); return inp > side || inp === side && i.p.mode === 'compare';
  }
  private cmpOut(x: number, y: number, z: number, i: Info) { const inp = this.cmpIn(x, y, z, i); if (!inp) return 0; const side = this.alternate(x, y, z, i); return side > inp ? 0 : i.p.mode === 'subtract' ? inp - side : inp; }
  private prioritize(x: number, y: number, z: number, i: Info) { const o = OPP[i.p.facing as Dir], s = this.of(this.at(x, y, z, o)); return this.isDiode(s) && s!.p.facing !== o; }

  // ─── мир
  /** блок сменил состояние сам (сигнал, тик) — соседи узнают так, как в игре у этого блока (флаги setBlock и onPlace):
   *  провод — флаг 2, потом клетка и 6 соседей в порядке HashSet, каждой — 6 соседей; факел — флаг 3: onPlace (6 соседей — каждому
   *  updateNeighborsAt), потом 6 соседей самого; лампа, дверь, люк, калитка — флаг 2, соседи не узнают (видит наблюдатель: поршень рядом
   *  под квазисигналом не сработает); повторитель, компаратор — флаг 2, onPlace — клетка спереди и её соседи; рычаг, кнопка — флаг 3
   *  и updateNeighbours (снова сам и блок опоры); остальное (нотный блок, медная лампа…) — флаг 3: 6 соседей */
  private setState(x: number, y: number, z: number, i: Info, props: Record<string, string>) {
    this.src = i.n;
    const s = str(i.n, { ...i.p, ...props }), k = K(x, y, z), n = i.n; this.put(x, y, z, s); this.changed.add(k);
    if (n === 'redstone_wire') { this.shape(k); this.wireUpdates(x, y, z); return; } // провод: setBlock флагом 2 (формы), потом соседи
    else if (n === 'redstone_torch' || n === 'redstone_wall_torch') { for (const d of DIRS) this.multi(x + D[d][0], y + D[d][1], z + D[d][2]); this.multi(x, y, z); }
    else if (QUIET2.test(n)) { }
    else if (n === 'repeater' || n === 'comparator') this.front(x, y, z, i.p.facing as Dir);
    else if (n === 'lever' || /_button$/.test(n)) { this.multi(x, y, z); this.multi(x, y, z); const o = OPP[this.attached(i)]; this.multi(x + D[o][0], y + D[o][1], z + D[o][2]); }
    else { this.multi(x, y, z); this.forOutput(x, y, z, s); }
    this.shape(k);
  }
  /** setBlock без обновления соседей (флаг 2): только вид и наблюдатели */
  /** поршень сломал блок (Core: добыча, Block.dropResources) */
  onBreak?: (x: number, y: number, z: number, s: string) => void;
  /** Level.setBlock флагом 2 (крафтер «крафтит»): соседи не узнают, формы — да */
  /** запланировать тик блока (компостер) */
  scheduleAt(x: number, y: number, z: number, delay: number) { this.schedule(K(x, y, z), delay); }
  /** Level.updateNeighborsAt: соседи узнают (проигрыватель заиграл или замолчал) */
  neighborsAt(x: number, y: number, z: number) { this.src = this.of(this.get(x, y, z))?.n ?? ''; this.multi(x, y, z); }
  setQuietAt(x: number, y: number, z: number, s: string) { if (this.get(x, y, z) !== s) this.setQuiet(K(x, y, z), s); }
  /** выход компаратора (ComparatorBlockEntity.output): посчитанный ядром или из данных блока (OutputSignal — постройка из схемы) */
  /** проигрыватель играет: у песни есть время (ticks_since_song_started — как сохраняет игра) */
  private playing(k: string) { const [x, y, z] = P(k); return typeof (this.data(x, y, z) as { ticks_since_song_started?: number } | undefined)?.ticks_since_song_started === 'number'; }
  private outOf(k: string) { const v = this.out.get(k); if (v !== undefined) return v; const [x, y, z] = P(k), d = this.data(x, y, z) as { OutputSignal?: number } | undefined; return d?.OutputSignal ?? 0; }
  private setQuiet(k: string, s: string | null) { const [x, y, z] = P(k); this.put(x, y, z, s); this.changed.add(k); this.shape(k); }
  /** level.neighborChanged(pos): одна клетка узнаёт о смене */
  private queueAt(k: string) { this.addAndRun({ one: k }); }
  /** updateNeighborsAt: шесть соседей узнают о смене (по одному за шаг, порядок UPDATE_ORDER) */
  private updateAt(k: string, skip: Dir | null = null) { const [x, y, z] = P(k); this.multi(x, y, z, skip); }
  /** блок, от имени которого идут оповещения (block в neighborChanged) — запоминается в записи стопки; нужен развилке рельсов (RailBlock) */
  private src = '';
  private multi(x: number, y: number, z: number, skip: Dir | null = null) { this.addAndRun({ x, y, z, skip, i: UPDATE_ORDER[0] === skip ? 1 : 0 }); }
  private addAndRun(u: Upd) {
    if (this.chained++ >= 1000000) return; // MAX_CHAINED_NEIGHBOR_UPDATES
    u.src = this.src;
    if (this.running) { this.added.push(u); return; }
    this.stk.push(u); this.running = true;
    try {
      while (this.stk.length || this.added.length) {
        for (let i = this.added.length - 1; i >= 0; i--) this.stk.push(this.added[i]);
        this.added.length = 0;
        const top = this.stk[this.stk.length - 1];
        while (!this.added.length) if (!this.step(top)) { this.stk.pop(); break; }
      }
    } finally { this.stk.length = 0; this.added.length = 0; this.running = false; this.chained = 0; }
  }
  /** шаг записи: true — в записи ещё есть шаги */
  private step(u: Upd): boolean {
    this.src = u.src!;
    if ('one' in u) { this.react(u.one); return false; }
    if ('sh' in u) { this.shapeDir(u.sh, SHAPE_ORDER[u.i++] as Dir); return u.i < 6; }
    const d = UPDATE_ORDER[u.i++], X = u.x + D[d][0], Y = u.y + D[d][1], Z = u.z + D[d][2];
    if (this.reacts(this.get(X, Y, Z))) this.neighborChanged(K(X, Y, Z)); // соседу без реакции — пустой вызов (ключ не строим)
    if (u.i < 6 && UPDATE_ORDER[u.i] === u.skip) u.i++;
    return u.i < 6;
  }
  private react(k: string) { const [x, y, z] = P(k); if (this.reacts(this.get(x, y, z))) this.neighborChanged(k); } // соседу без реакции — пустой вызов
  /** спереди повторителя, компаратора, наблюдателя (updateNeighborsInFront): клетка спереди, потом её соседи, кроме него самого */
  private front(x: number, y: number, z: number, facing: Dir) {
    const o = OPP[facing], X = x + D[o][0], Y = y + D[o][1], Z = z + D[o][2];
    this.queueAt(K(X, Y, Z)); this.multi(X, Y, Z, facing);
  }
  /** провод сменил силу (DefaultRedstoneWireEvaluator.updatePowerStrength): клетка и 6 соседей — в порядке HashSet игры, каждой — 6 соседей */
  private wireUpdates(x: number, y: number, z: number) {
    for (const p of hashOrder([[x, y, z], ...DIRS.map(d => [x + D[d][0], y + D[d][1], z + D[d][2]])])) this.multi(p[0], p[1], p[2]);
  }
  /** RedStoneWireBlock.updateIndirectNeighbourShapes: провод сменил вид — провода по диагонали (на ступень ниже и выше) пересчитывают
   *  сторону к нему, если он смотрит туда и рядом не провод */
  private wireIndirect(x: number, y: number, z: number, st: string) {
    const i = this.of(st); if (i?.n !== 'redstone_wire') return;
    for (const d of ['north', 'east', 'south', 'west'] as Dir[]) { if ((i.p[d] ?? 'none') === 'none') continue; const X = x + D[d][0], Z = z + D[d][2];
      if (this.of(this.get(X, y, Z))?.n === 'redstone_wire') continue;
      for (const Y of [y - 1, y + 1]) if (this.of(this.get(X, Y, Z))?.n === 'redstone_wire') this.shapeOne(K(X, Y, Z), OPP[d] as Dir); }
  }
  /** одна клетка узнаёт, что сменился сосед в направлении d (level.neighborShapeChanged) — то же, что в shape, для одного соседа */
  private shapeOne(ok: string, d: Dir) { const [X, Y, Z] = P(ok); this.shape(K(X + D[d][0], Y + D[d][1], Z + D[d][2]), OPP[d] as Dir); }
  /** провод поставили или убрали: соседние провода по углам (RedStoneWireBlock.updateNeighborsOfNeighboringWires) */
  private wireCorners(x: number, y: number, z: number) {
    const corner = (X: number, Y: number, Z: number) => { if (this.of(this.get(X, Y, Z))?.n !== 'redstone_wire') return; this.multi(X, Y, Z); for (const d of DIRS) this.multi(X + D[d][0], Y + D[d][1], Z + D[d][2]); };
    for (const d of HORIZ) corner(x + D[d][0], y, z + D[d][2]);
    for (const d of HORIZ) { const X = x + D[d][0], Z = z + D[d][2]; if (this.conductor(this.get(X, y, Z))) corner(X, y + 1, Z); else corner(X, y - 1, Z); }
  }
  /** блок в клетке k сменился — наблюдатели, которые смотрят на неё, сработают (ObserverBlock.updateShape) */
  /** опору соседей проверяем сразу только там, где это сверено с игрой (голова поршня встала или ушла); остальное — после тика (loose) */
  private support = false;
  private shapeSupport(k: string) { this.support = true; try { this.shape(k); } finally { this.support = false; } }
  // формы соседей — через ту же стопку, что и оповещения (1.21.2+: neighborShapeChanged → CollectingNeighborUpdater.shapeUpdate):
  // блок с флагом 3 сначала ставит оповещение соседей, потом формы — и всё, что вызвали оповещения, идёт раньше форм (рельсы с питанием)
  private shape(k: string, only?: Dir) { if (only) this.shapeDir(k, only); else this.addAndRun({ sh: k, i: 0 }); }
  private shapeDir(k: string, e: Dir) {
    const [x, y, z] = P(k);
    { const d = OPP[e] as Dir, ok = K(x + D[e][0], y + D[e][1], z + D[e][2]), os = this.get(x + D[e][0], y + D[e][1], z + D[e][2]), i = this.of(os);
      if (i && FALLING.test(i.n)) this.schedule(ok, 2); // FallingBlock.updateShape: через 2 тика проверить падение (в порядке игры — сразу)
      if (i?.n === 'farmland' && e === 'down' && !farmOk(this.get(x, y, z))) this.schedule(ok, 1); // FarmBlock.updateShape: сверху не твёрдое (или движущийся блок) — через тик в землю
      if (os && this.support && this.onShapeSupport?.(ok, os)) { this.changed.add(ok); this.updateAt(ok); return; } // updateShape → не держится: Block.updateOrDestroy — ломается сразу, с добычей
      if (i?.n === 'observer') { if (i.p.facing === d && i.p.powered !== 'true' && !this.sched.has(ok)) this.schedule(ok, 2); }
      // повторитель: сосед сбоку сменился — запертость (DiodeBlock.updateShape → setBlock: onPlace — клетка спереди и её соседи)
      // провод (RedStoneWireBlock.updateShape): сверху — все стороны заново; сбоку — только эта сторона, если связь та же и он не крест,
      // иначе заново из креста с этой стороной; флаг без 1 — соседи не узнают, формы и провода по диагонали — дальше
      else if (i?.n === 'redstone_wire' && d !== 'down') { const [X, Y, Z] = P(ok), g = (a: number, b: number, c: number) => this.get(X + a, Y + b, Z + c), conn = (v?: string) => !!v && v !== 'none';
        let ns: string;
        if (d === 'up') ns = wireConn(i.p.power, HORIZ.every(h => !conn(i.p[h])), g, this.full);
        else { const sd = wireSide(g, this.full, d, !this.conductor(g(0, 1, 0))), cross = HORIZ.every(h => conn(i.p[h]));
          ns = conn(sd) === conn(i.p[d]) && !cross ? str(i.n, { ...i.p, [d]: sd }) : wireConn(i.p.power, false, g, this.full); }
        if (ns !== os) { this.put(X, Y, Z, ns); this.changed.add(ok); this.shape(ok); this.wireIndirect(X, Y, Z, os!); this.wireIndirect(X, Y, Z, ns); } }
      // нить: сосед сбоку сменился — соединение с ним (TripWireBlock.updateShape: к нити и к крюку, который смотрит на неё); флаг без 1 —
      // соседи не узнают, формы — дальше
      else if (i?.n === 'tripwire' && AXIS[d] !== 'y') { const t = this.of(this.get(x, y, z)), c = String(t?.n === 'tripwire' || (t?.n === 'tripwire_hook' && t.p.facing === OPP[d]));
        if (i.p[d] !== c) { const [X, Y, Z] = P(ok); this.put(X, Y, Z, str(i.n, { ...i.p, [d]: c })); this.changed.add(ok); this.shape(ok); } }
      // сундук: половина пары пропала (ChestBlock.updateShape: сосед в сторону пары — не такой же сундук) — одиночный; флаг без 1
      else if ((i?.n === 'chest' || i?.n === 'trapped_chest') && (i.p.type === 'left' || i.p.type === 'right') && AXIS[d] !== 'y') {
        const cw: Record<string, string> = { north: 'east', east: 'south', south: 'west', west: 'north' }, ccw: Record<string, string> = { north: 'west', west: 'south', south: 'east', east: 'north' };
        const conn = i.p.type === 'left' ? cw[i.p.facing] : ccw[i.p.facing], t = this.of(this.get(x, y, z));
        if (conn === d && t?.n !== i.n) { const [X, Y, Z] = P(ok); this.put(X, Y, Z, str(i.n, { ...i.p, type: 'single' })); this.changed.add(ok); this.shape(ok); } }
      // стена, забор, панель, решётка, ступени (updateShape): связь с соседом — сразу, и дальше по цепочке (как setBlock с флагом 2)
      // updateShape меняет только сторону d (FenceBlock, IronBarsBlock); стена — ещё и up (WallBlock.sideUpdate/topUpdate); ступени — форму целиком
      else if (i && this.onConnect && CONNECTS.test(i.n)) { const full = this.of(this.onConnect(ok, os!))!, wall = i.n.endsWith('_wall'),
          keep = i.n.endsWith('_stairs') ? (AXIS[d] === 'y' ? [] : ['shape']) : d === 'down' ? [] : d === 'up' ? (wall ? ['up'] : []) : wall ? [d, 'up'] : [d];
        const ns = keep.length ? str(i.n, { ...i.p, ...Object.fromEntries(keep.map(q => [q, full.p[q]])) }) : os!; if (ns !== os) { const [X, Y, Z] = P(ok); this.put(X, Y, Z, ns); this.changed.add(ok); this.shape(ok); } }
      else if (i?.n === 'repeater' && AXIS[d] !== AXIS[i.p.facing as Dir]) { const [X, Y, Z] = P(ok), lk = String(this.locked(X, Y, Z, i));
        if (lk !== i.p.locked) { this.put(X, Y, Z, str(i.n, { ...i.p, locked: lk })); this.changed.add(ok); this.front(X, Y, Z, i.p.facing as Dir); this.shape(ok); } } }
  }

  /** соседи соседей узнают о смене (updateNeighborsAt вокруг блока и вокруг того, что он заряжает) */
  private bump(x: number, y: number, z: number) { this.multi(x, y, z); for (const d of DIRS) this.multi(x + D[d][0], y + D[d][1], z + D[d][2]); }
  /** соседи узнают о смене блока s в клетке x,y,z — так, как его оповещает игра (не всегда «соседи соседей»):
   *  обычный блок (блок редстоуна, лампа…) — 6 соседей (setBlock, флаг 1); провод и факел — соседи соседей
   *  (RedStoneWireBlock, RedstoneTorchBlock.onPlace); рычаг, кнопка — соседи и соседи блока, к которому приделаны (updateNeighbours);
   *  нажимная плита — соседи и соседи блока под ней; повторитель, компаратор, наблюдатель — клетка спереди и её соседи
   *  (updateNeighborsInFront). Поэтому поршень, запитанный через блок сверху (квази-связь), узнаёт о сигнале не всегда — как в игре */
  private emit(x: number, y: number, z: number, st: string | null | undefined, placed: boolean, pre?: Map<string, string | null>) {
    // правка снаружи (как setBlock с флагом 3): старый блок уходит (affectNeighborsAfterRemoval), новый ставится (onPlace), потом 6 соседей
    const i = st ? this.of(st) : null, n = i?.n || ''; this.src = n;
    if (n === 'redstone_torch' || n === 'redstone_wall_torch') for (const d of DIRS) this.multi(x + D[d][0], y + D[d][1], z + D[d][2]);
    else if (n === 'redstone_wire') { if (placed) { this.multi(x, y + 1, z); this.multi(x, y - 1, z); } else for (const d of DIRS) this.multi(x + D[d][0], y + D[d][1], z + D[d][2]); this.wireCorners(x, y, z); }
    else if (n === 'repeater' || n === 'comparator') this.front(x, y, z, i!.p.facing as Dir);
    else if (n === 'observer' && !placed && i!.p.powered === 'true') this.front(x, y, z, i!.p.facing as Dir);
    else if ((n === 'lever' || /_button$/.test(n)) && i!.p.powered === 'true') { this.multi(x, y, z); const o = OPP[this.attached(i!)]; this.multi(x + D[o][0], y + D[o][1], z + D[o][2]); }
    else if (/_pressure_plate$/.test(n) && (i!.p.powered === 'true' || +i!.p.power > 0)) { this.multi(x, y, z); this.multi(x, y - 1, z); }
    else if (n === 'detector_rail' && placed) this.railCheck(x, y, z, i!); // DetectorRailBlock.onPlace: вагонетка уже на нём
    else if ((n === 'powered_rail' || n === 'activator_rail' || n === 'detector_rail') && !placed) { if (i!.p.shape.startsWith('ascending')) this.multi(x, y + 1, z); this.multi(x, y, z); this.multi(x, y - 1, z); } // BaseRailBlock: убрали
    else if (!placed && CONTAINER.test(n)) this.forOutput(x, y, z, st); // Containers.updateNeighboursAfterDestroy: компараторы рядом и за блоком
    else if (n === 'tripwire') this.wireSource(x, y, z, placed ? st! : str(n, { ...i!.p, powered: 'true' }), pre); // TripWireBlock.onPlace / affectNeighborsAfterRemoval
    else if (n === 'tripwire_hook' && !placed && (i!.p.attached === 'true' || i!.p.powered === 'true')) { // TripWireHookBlock.onRemoved
      this.hookCalc(K(x, y, z), st!, true, false, -1, null); if (i!.p.powered === 'true') this.hookNotify(x, y, z, i!.p.facing as Dir); }
  }
  // ─── полки (ShelfBlock, SideChainPartBlock): запитанные полки одной стороны — в цепочку до трёх
  /** setBlockAndUpdate полки: onPlace — внутри смены блока, раньше оповещения соседей */
  private shelfSet(x: number, y: number, z: number, st: string) {
    const k = K(x, y, z), old = this.get(x, y, z); if (old === st) return;
    this.put(x, y, z, st); this.changed.add(k); this.shelfPlace(x, y, z, st, old); this.multi(x, y, z); this.forOutput(x, y, z, st); this.shape(k);
  }
  /** сосед для цепочки: часть цепочки (side_chain), если полка запитана и смотрит туда же, иначе null */
  private shelfPart(x: number, y: number, z: number, f: string) { const i = this.of(this.get(x, y, z)); return i && SHELF.test(i.n) && i.p.powered === 'true' && i.p.facing === f ? i.p.side_chain : null; }
  /** getAllBlocksConnectedTo: сколько полок в цепочке с этой (влево и вправо, не дальше 2 шагов) */
  private shelfChain(x: number, y: number, z: number) {
    const i = this.of(this.get(x, y, z)); if (!i || !SHELF.test(i.n) || i.p.powered !== 'true') return 0; const f = i.p.facing; let n = 1;
    for (const [d, end] of [[CW[f], 'left'], [CCW[f], 'right']] as [Dir, string][]) for (let st = 1; st < 3; st++) {
      const part = this.shelfPart(x + D[d][0] * st, y, z + D[d][2] * st, f); if (part === 'center' || part === end) n++; if (part === null || part !== 'center') break; }
    return n;
  }
  private shelfSetPart(x: number, y: number, z: number, part: string) { const s = this.get(x, y, z), i = this.of(s); if (i && i.p.side_chain !== part) this.shelfSet(x, y, z, str(i.n, { ...i.p, side_chain: part })); }
  /** ShelfBlock.onPlace: запитали — пристроиться к цепочкам слева и справа (если вместе не больше трёх); погасла — соседи отцепляются */
  private shelfPlace(x: number, y: number, z: number, st: string, old: string | undefined) {
    const i = this.of(st)!, f = i.p.facing, l = CW[f] as Dir, r = CCW[f] as Dir, L = [x + D[l][0], y, z + D[l][2]] as const, R = [x + D[r][0], y, z + D[r][2]] as const;
    const lp = this.shelfPart(...L, f), rp = this.shelfPart(...R, f);
    if (i.p.powered !== 'true') { // updateNeighborsAfterPoweringDown
      if (lp !== null) this.shelfSetPart(...L, lp === 'right' || lp === 'center' ? 'right' : 'unconnected');
      if (rp !== null) this.shelfSetPart(...R, rp === 'center' || rp === 'left' ? 'left' : 'unconnected'); return; }
    const o = old ? this.of(old) : null; // isBeingUpdatedByNeighbor: уже в цепочке или была в ней
    if (i.p.side_chain !== 'unconnected' || o && SHELF.test(o.n) && o.p.powered === 'true' && o.p.side_chain !== 'unconnected') return;
    const left = lp !== null ? this.shelfChain(...L) : 0, right = rp !== null ? this.shelfChain(...R) : 0; let self = 'unconnected', cur = 1;
    if (left > 0 && cur + left <= 3) { self = 'right'; this.shelfSetPart(...L, lp === 'unconnected' || lp === 'left' ? 'left' : 'center'); cur += left; }
    if (right > 0 && cur + right <= 3) { self = self === 'right' ? 'center' : 'left'; this.shelfSetPart(...R, rp === 'unconnected' || rp === 'right' ? 'right' : 'center'); }
    this.shelfSetPart(x, y, z, self);
  }
  /** PoweredRailBlock.findPoweredRailSignal: следующий рельс по линии (вперёд или назад; на наклоне — вверх или вниз) */
  private railFind(x: number, y: number, z: number, i: Info, fwd: boolean, depth: number): boolean {
    if (depth >= 8) return false;
    let below = true, sh = i.p.shape;
    switch (sh) {
      case 'north_south': z += fwd ? 1 : -1; break;
      case 'east_west': x += fwd ? -1 : 1; break;
      case 'ascending_east': if (fwd) x--; else { x++; y++; below = false; } sh = 'east_west'; break;
      case 'ascending_west': if (fwd) { x--; y++; below = false; } else x++; sh = 'east_west'; break;
      case 'ascending_north': if (fwd) z++; else { z--; y++; below = false; } sh = 'north_south'; break;
      case 'ascending_south': if (fwd) { z++; y++; below = false; } else z--; sh = 'north_south'; break;
    }
    return this.railSame(x, y, z, i.n, fwd, depth, sh) || (below && this.railSame(x, y - 1, z, i.n, fwd, depth, sh));
  }
  private railSame(x: number, y: number, z: number, n: string, fwd: boolean, depth: number, dir: string): boolean {
    const j = this.of(this.get(x, y, z)); if (j?.n !== n) return false; const m = j.p.shape;
    if (dir === 'east_west' && (m === 'north_south' || m === 'ascending_north' || m === 'ascending_south')) return false;
    if (dir === 'north_south' && (m === 'east_west' || m === 'ascending_east' || m === 'ascending_west')) return false;
    if (j.p.powered !== 'true') return false;
    return this.hasNeighborSignal(x, y, z) || this.railFind(x, y, z, j, fwd, depth + 1);
  }
  // ─── нить и крюк (TripWireBlock, TripWireHookBlock)
  /** setBlockAndUpdate (флаг 3): то же — ничего; иначе соседи и формы */
  /** Level.setBlock с флагами 3 (11): соседи узнают, формы — раздатчик вылил воду, забрал ведром (Core) */
  setBlockAndUpdate(x: number, y: number, z: number, s: string | null) { const was = this.get(x, y, z) ?? null; if (was === s) return; const k = K(x, y, z); this.src = this.of(was ?? undefined)?.n ?? ''; this.put(x, y, z, s); this.changed.add(k); this.multi(x, y, z); if (s) this.forOutput(x, y, z, s); this.shape(k); }
  /** тик раздатчика и выбрасывателя (DispenserBlock.tick → dispenseFrom) — предметы у Core (hoppers.ts) */
  onDispense: ((x: number, y: number, z: number, s: string) => void) | null = null;
  onLiquid?: (x: number, y: number, z: number) => void;
  private setUpd(x: number, y: number, z: number, s: string) { const was = this.get(x, y, z); if (was === s) return; const k = K(x, y, z); this.src = this.of(was)?.n ?? ''; this.put(x, y, z, s); this.changed.add(k); this.multi(x, y, z); this.forOutput(x, y, z, s); this.shape(k); }
  /** Level.updateNeighbourForOutputSignal: у блока со «счётом» сменилось состояние (флаг 1) — компараторы рядом по горизонтали и за проводящим блоком */
  private forOutput(x: number, y: number, z: number, st: string | null | undefined) {
    if (analogOf(st || undefined) === null) return;
    for (const d of ['north', 'east', 'south', 'west'] as Dir[]) { const X = x + D[d][0], Z = z + D[d][2], n = this.get(X, y, Z);
      if (this.of(n)?.n === 'comparator') this.queueAt(K(X, y, Z)); else if (this.conductor(n) && this.of(this.get(X + D[d][0], y, Z + D[d][2]))?.n === 'comparator') this.queueAt(K(X + D[d][0], y, Z + D[d][2])); }
  }
  /** getAnalogOutputSignal: число из состояния (analogOf) или заполненность контейнера (getRedstoneSignalFromContainer); null — блок числа не даёт */
  /** f — куда смотрит компаратор (у полки число только сзади: компаратор смотрит туда же, куда она) */
  private analog(x: number, y: number, z: number, f?: Dir): number | null {
    const st = this.get(x, y, z), v = analogOf(st), n = st ? this.of(st)!.n : '';
    if (n === 'lectern') { if (this.of(st)!.p.has_book !== 'true') return 0; // LecternBlockEntity.getRedstoneSignal: доля страниц × 14 + 1
      const d = this.data(x, y, z) as { Page?: number, Book?: { components?: Record<string, { pages?: unknown[] }> } } | undefined, cp = d?.Book?.components;
      const pages = (cp?.['minecraft:written_book_content']?.pages ?? cp?.['minecraft:writable_book_content']?.pages ?? []).length;
      const page = Math.min(Math.max(d?.Page ?? 0, 0), pages - 1), prog = pages > 1 ? Math.fround(page / Math.fround(pages - 1)) : 1;
      return Math.floor(Math.fround(prog * 14)) + (d?.Book ? 1 : 0); }
    if (n === 'detector_rail') return this.of(st)!.p.powered === 'true' ? this.carts?.(Redstone.railBox(x, y, z)).fill ?? 0 : 0; // getAnalogOutputSignal: заполненность вагонетки на нём
    if (n === 'jukebox') { const r = (this.data(x, y, z) as { RecordItem?: { id: string } } | undefined)?.RecordItem; return r ? SONGS[r.id.replace(/^minecraft:/, '')]?.[0] ?? 0 : 0; }
    if (n === 'chiseled_bookshelf') return ((this.data(x, y, z) as { last_interacted_slot?: number } | undefined)?.last_interacted_slot ?? -1) + 1;
    if (/_shelf$/.test(n) && n !== 'shelf_mushroom') { if (f && f !== this.of(st)!.p.facing) return 0; // ShelfBlock: биты занятых слотов, только сзади
      const its = (this.data(x, y, z) as Container | undefined)?.Items || []; let r = 0; for (const t of its) if (t.count > 0 && t.Slot < 3) r |= 1 << t.Slot; return r; }
    if (st && this.of(st)!.n === 'crafter') { const d = this.data(x, y, z) as { Items?: { Slot: number, count: number }[], disabled_slots?: number[] } | undefined; let c = 0; // CrafterBlockEntity.getRedstoneSignal: занятые и отключённые слоты
      for (let i = 0; i < 9; i++) if (d?.Items?.some(t => t.Slot === i && t.count > 0) || d?.disabled_slots?.includes(i)) c++; return c; }
    if (v === null || !st || !FILLS.test(this.of(st)!.n)) return v;
    const i = this.of(st)!, part = (X: number, Y: number, Z: number, s: string) => ({ size: slotsOf(s), items: (this.data(X, Y, Z) as Container | undefined)?.Items || [] });
    if (!CHESTS.test(i.n)) return containerSignal([part(x, y, z, st)]);
    // ChestBlock.combine (getContainer, ignoreBeingBlocked = false): сверху проводящий блок — сундука «нет» (0); пара — обе половины, правая первой
    const blocked = (X: number, Y: number, Z: number) => this.conductor(this.get(X, Y + 1, Z));
    if (blocked(x, y, z)) return 0;
    const d = chestPartner(st); if (!d) return containerSignal([part(x, y, z, st)]);
    const X = x + d[0], Z = z + d[1], ns = this.get(X, y, Z), j = this.of(ns);
    if (!ns || !j || j.n !== i.n || j.p.type === 'single' || j.p.type === i.p.type || j.p.facing !== i.p.facing) return containerSignal([part(x, y, z, st)]);
    if (blocked(X, y, Z)) return 0;
    const me = part(x, y, z, st), other = part(X, y, Z, ns); return containerSignal(i.p.type === 'right' ? [me, other] : [other, me]);
  }
  /** у контейнера сменились предметы (BlockEntity.setChanged) — компараторы рядом узнают (updateNeighbourForOutputSignal) */
  dataChanged(x: number, y: number, z: number) { const st = this.get(x, y, z); if (!st) return; this.forOutput(x, y, z, st); }
  /** нить поставили или убрали — крюки по линии на юг и на запад пересчитывают натяжение (TripWireBlock.updateSource) */
  private wireSource(x: number, y: number, z: number, st: string, pre?: Map<string, string | null>) {
    for (const d of ['south', 'west'] as Dir[]) for (let n = 1; n < 42; n++) {
      const X = x + D[d][0] * n, Z = z + D[d][2] * n, b = this.of(this.get(X, y, Z));
      if (b?.n === 'tripwire_hook') { if (b.p.facing === OPP[d]) this.hookCalc(K(X, y, Z), this.get(X, y, Z)!, false, true, n, st, pre); break; }
      if (b?.n !== 'tripwire') break;
    }
  }
  /** крюк: сам и блок, на котором висит, — соседи узнают (TripWireHookBlock.notifyNeighbors) */
  private hookNotify(x: number, y: number, z: number, f: Dir) { this.src = 'tripwire_hook'; const o = OPP[f]; this.multi(x, y, z); this.multi(x + D[o][0], y + D[o][1], z + D[o][2]); }
  /** TripWireHookBlock.calculateState: натянута ли нить до второго крюка (до 41 клетки), тронута ли — оба крюка и нить */
  /** pre — что было до правки: в игре onPlace нити идёт раньше подгонки форм соседей, крюк видит соседние нити ещё старыми и записывает
   *  их такими (соединение с новой нитью у дальней соседки теряется — как в игре) */
  private hookCalc(k: string, st: string, destroyed: boolean, canUpdate: boolean, source: number, sourceState: string | null, pre?: Map<string, string | null>) {
    const [x, y, z] = P(k), hi = this.of(st)!, f = hi.p.facing as Dir, was = hi.p.attached === 'true', wasP = hi.p.powered === 'true';
    let attached = !destroyed, powered = false, recv = 0; const wires: (Info | null)[] = [];
    for (let n = 1; n < 42; n++) {
      const X = x + D[f][0] * n, Z = z + D[f][2] * n, pk = pre && K(X, y, Z); let w = this.of(pk && pre!.has(pk) && n !== source ? pre!.get(pk) || undefined : this.get(X, y, Z));
      if (w?.n === 'tripwire_hook') { if (w.p.facing === OPP[f]) recv = n; break; }
      if (w?.n !== 'tripwire' && n !== source) { wires[n] = null; attached = false; continue; }
      if (n === source && sourceState) w = this.of(sourceState);
      const armed = w!.p.disarmed !== 'true'; powered ||= armed && w!.p.powered === 'true'; wires[n] = w;
      if (n === source) { this.schedule(k, 10); attached &&= armed; }
    }
    attached &&= recv > 1; powered &&= attached;
    const ns = (face: Dir) => str('tripwire_hook', { attached: String(attached), facing: face, powered: String(powered) });
    if (recv > 0) { const X = x + D[f][0] * recv, Z = z + D[f][2] * recv; this.setUpd(X, y, Z, ns(OPP[f] as Dir)); this.hookNotify(X, y, Z, OPP[f] as Dir);
      if (this.of(this.get(x, y, z))?.n !== 'tripwire_hook') { const r = this.of(ns(f))!; if (r.p.attached === 'true' || r.p.powered === 'true') this.hookCalc(k, ns(f), true, false, -1, null); if (powered) this.hookNotify(x, y, z, f); return; } }
    if (!destroyed) { this.setUpd(x, y, z, ns(f)); if (canUpdate) this.hookNotify(x, y, z, f); }
    if (was !== attached) for (let n = 1; n < recv; n++) { const w = wires[n]; if (!w) continue; const X = x + D[f][0] * n, Z = z + D[f][2] * n, cur = this.of(this.get(X, y, Z));
      if (cur?.n === 'tripwire' || cur?.n === 'tripwire_hook') this.setUpd(X, y, Z, str(w.n, { ...w.p, attached: String(attached) })); }
  }
  private reactC = new Map<string, boolean>();
  /** реагирует ли блок на смену соседа здесь (neighborChanged ниже): провод, факел, лампа, двери, люки, калитки, медная лампа, повторитель, поршень, голова поршня, компаратор */
  private reacts(s: string | undefined) {
    if (!s) return false; let v = this.reactC.get(s);
    if (v === undefined) { const n = this.of(s)!.n; v = /^(redstone_wire|rail|redstone_torch|redstone_wall_torch|redstone_lamp|repeater|comparator|piston|sticky_piston|piston_head|dispenser|dropper|crafter|note_block|hopper|powered_rail|activator_rail|tnt|water|lava|big_dripleaf)$/.test(n) || /_door$|_trapdoor$|_fence_gate$|(^|_)copper_bulb$/.test(n) || SHELF.test(n); this.reactC.set(s, v); }
    return v;
  }
  private thisTick = new Set<string>();
  private schedule(k: string, delay: number, pr = 0) { if (this.trace) this.trace(['sched', ...P(k), this.of(this.get(...P(k) as [number, number, number]))?.n ?? '']); // журнал — как LevelTicks.schedule: и повторные
    if (!this.sched.has(k)) this.sched.set(k, { t: this.time + delay, pr, seq: this.seq++ }); }
  private neighborChanged(k: string) {
    const [x, y, z] = P(k), s = this.get(x, y, z), i = this.of(s); if (!i) return; const n = i.n, p = i.p;
    if (n === 'water' || n === 'lava') { this.onLiquid?.(x, y, z); return; } // LiquidBlock.neighborChanged — сразу, по порядку оповещений
    if (n === 'redstone_wire') { const t = this.wireTarget(x, y, z); if (t !== (+p.power || 0) && this.get(x, y, z) === s) this.setState(x, y, z, i, { power: String(t) }); return; }
    if (n === 'redstone_torch' || n === 'redstone_wall_torch') { if ((p.lit === 'true') === this.torchIn(x, y, z, i) && !this.thisTick.has(k)) this.schedule(k, 2); return; }
    // RailBlock.updateState: развилка (рельсы ровно с трёх сторон) — от источника сигнала (isSignalSource) выбирает форму заново
    if (n === 'rail') { if (SOURCE.test(this.src)) switchRail((a, b, c) => this.get(a, b, c), (a, b, c, v) => this.setUpd(a, b, c, v), [x, y, z], this.hasNeighborSignal(x, y, z)); return; }
    if (n === 'crafter') { // CrafterBlock.neighborChanged: сигнал рядом (без квази-связи) — «сработал», тик через 4; погас — и «крафтит» гаснет (флаг 2)
      const should = this.hasNeighborSignal(x, y, z), on = p.triggered === 'true';
      if (should && !on) { this.schedule(k, 4); this.setQuiet(k, str(i.n, { ...p, triggered: 'true' })); }
      else if (!should && on) this.setQuiet(k, str(i.n, { ...p, triggered: 'false', crafting: 'false' }));
      return;
    }
    if (n === 'tnt') { if (this.hasNeighborSignal(x, y, z)) this.onPrime?.(x, y, z); return; } // TntBlock.neighborChanged / onPlace: сигнал — поджечь (сущность), блок — в воздух
    if (n === 'dispenser' || n === 'dropper') { // DispenserBlock.neighborChanged: сигнал рядом или (квази-связь) над ним — «сработал» (флаг 2: без
      // оповещения соседей, но форма меняется — наблюдатель видит; на этом держатся двери с наблюдателями), тик через 4 — выбросить предмет
      const should = this.hasNeighborSignal(x, y, z) || this.hasNeighborSignal(x, y + 1, z), on = p.triggered === 'true';
      if (should && !on) { this.schedule(k, 4); this.setQuiet(k, str(i.n, { ...p, triggered: 'true' })); }
      else if (!should && on) this.setQuiet(k, str(i.n, { ...p, triggered: 'false' }));
      return;
    }
    // нотный блок (NoteBlock.neighborChanged): сигнал пришёл или ушёл — powered, setBlockAndUpdate (соседи узнают); наблюдатель видит
    // полка (ShelfBlock.neighborChanged): сигнал пришёл или ушёл — powered (погасла — без цепочки), setBlockAndUpdate; onPlace — цепочка полок
    if (SHELF.test(n)) { const sg = this.hasNeighborSignal(x, y, z); if (sg !== (p.powered === 'true')) this.shelfSet(x, y, z, str(n, { ...p, powered: String(sg), ...(sg ? {} : { side_chain: 'unconnected' }) })); return; }
    if (n === 'big_dripleaf') { if (this.hasNeighborSignal(x, y, z)) this.tilt(k, i, 'none'); return; } // BigDripleafBlock.neighborChanged: сигнал — выпрямить
    if (n === 'note_block') { const sg = this.hasNeighborSignal(x, y, z); if (sg !== (p.powered === 'true')) this.setState(x, y, z, i, { powered: String(sg) }); return; }
    // воронка (HopperBlock.checkPoweredState): под сигналом выключена — enabled, флаг 2 (соседи не узнают, наблюдатель видит)
    if (n === 'hopper') { const on = !this.hasNeighborSignal(x, y, z); if (on !== (p.enabled !== 'false')) this.setQuiet(k, str(n, { ...p, enabled: String(on) })); return; }
    if (n === 'redstone_lamp') { const lit = p.lit === 'true'; if (lit !== this.hasNeighborSignal(x, y, z)) { if (lit) this.schedule(k, 4); else this.setState(x, y, z, i, { lit: 'true' }); } return; }
    if (/_door$/.test(n)) {
      const oy = p.half === 'lower' ? 1 : -1, sg = this.hasNeighborSignal(x, y, z) || this.hasNeighborSignal(x, y + oy, z);
      if (sg !== (p.powered === 'true')) { const v = String(sg); this.setState(x, y, z, i, { powered: v, open: v }); const o = this.of(this.get(x, y + oy, z)); if (o?.n === n) this.setState(x, y + oy, z, o, { powered: v, open: v }); } // вторая половина — та же (updateShape)
      return;
    }
    if (/_trapdoor$/.test(n) || /_fence_gate$/.test(n)) { const sg = this.hasNeighborSignal(x, y, z); if (sg !== (p.powered === 'true')) this.setState(x, y, z, i, { powered: String(sg), open: String(sg) }); return; }
    // рельсы с питанием и активирующие (PoweredRailBlock.updateState): сигнал рядом или по цепочке таких же рельсов не дальше 8;
    // сменилось — setBlockAndUpdate, потом блок под рельсом (и над наклонным)
    if (n === 'powered_rail' || n === 'activator_rail') { const should = this.hasNeighborSignal(x, y, z) || this.railFind(x, y, z, i, true, 0) || this.railFind(x, y, z, i, false, 0);
      if (should !== (p.powered === 'true')) { this.setUpd(x, y, z, str(n, { ...p, powered: String(should) })); this.multi(x, y - 1, z); if (p.shape.startsWith('ascending')) this.multi(x, y + 1, z); } return; }
    if (/(^|_)copper_bulb$/.test(n)) { const sg = this.hasNeighborSignal(x, y, z); if (sg !== (p.powered === 'true')) this.setState(x, y, z, i, { powered: String(sg), ...(p.powered !== 'true' ? { lit: String(p.lit !== 'true') } : {}) }); return; } // включился сигнал — лампа переключается
    if (n === 'repeater') {
      if (this.locked(x, y, z, i)) return; // DiodeBlock.checkTickOnNeighbor: запертость — по миру сейчас, свойство locked меняет форма (shape)
      const on = p.powered === 'true'; if (on !== this.shouldOn(x, y, z, i) && !this.thisTick.has(k)) this.schedule(k, (+p.delay || 1) * 2, this.prioritize(x, y, z, i) ? -3 : on ? -2 : -1);
      return;
    }
    if (n === 'piston' || n === 'sticky_piston') {
      if (p.extended === 'true') { // голову сломали — основание ломается тоже (PistonHeadBlock.affectNeighborsAfterRemoval)
        const f = p.facing as Dir, fk = K(x + D[f][0], y + D[f][1], z + D[f][2]), h = this.of(this.get(x + D[f][0], y + D[f][1], z + D[f][2]));
        if (this.retracting !== k && !this.moving.has(fk) && !(h?.n === 'piston_head' && h.p.facing === f && (h.p.type === 'sticky') === (n === 'sticky_piston'))) { this.setQuiet(k, null); this.updateAt(k); return; }
      }
      this.checkExtend(k, x, y, z, i); return;
    }
    if (n === 'piston_head') { // PistonHeadBlock: без основания ломается; с основанием — передаёт ему обновление
      const f = p.facing as Dir, bk = K(x - D[f][0], y - D[f][1], z - D[f][2]), b = this.of(this.get(x - D[f][0], y - D[f][1], z - D[f][2]));
      if (this.moving.has(bk)) return;
      if (b && b.n === (p.type === 'sticky' ? 'sticky_piston' : 'piston') && b.p.facing === f && b.p.extended === 'true') this.neighborChanged(bk);
      else { this.setQuiet(k, null); this.updateAt(k); }
      return;
    }
    if (n === 'comparator') { if (!this.sched.has(k) && !this.thisTick.has(k) && (this.cmpOut(x, y, z, i) !== this.outOf(k) || (p.powered === 'true') !== this.shouldOn(x, y, z, i))) this.schedule(k, 2, this.prioritize(x, y, z, i) ? -1 : 0); }
  }
  private torchIn(x: number, y: number, z: number, i: Info) { // факел гаснет, если заряжен блок, к которому он приделан
    if (i.n === 'redstone_torch') return this.hasSignal(x, y - 1, z, 'down');
    const o = OPP[i.p.facing as Dir]; return this.hasSignal(x + D[o][0], y + D[o][1], z + D[o][2], o);
  }
  /** сколько сущностей в коробке [x0, y0, z0, x1, y1, z1] (getEntitiesOfClass); living — только живые (каменная плита) */
  entityCount: ((b: number[], living: boolean) => number) | null = null;
  /** сущность коснулась блока (entityInside): плита — проверить, если не нажата; нить — нажать, если не нажата и не ждёт тика */
  entityInside(x: number, y: number, z: number, standing = false) {
    const k = K(x, y, z), i = this.of(this.get(x, y, z)); if (!i) return;
    if (i.n === 'big_dripleaf') { if (standing && i.p.tilt === 'none' && !this.hasNeighborSignal(x, y, z)) this.tilt(k, i, 'unstable'); } // стоит сверху (на земле, выше 11/16)
    else if (PLATE.test(i.n)) { if (plateSignal(i.p) === 0) this.plateCheck(x, y, z, i, 0); }
    else if (i.n === 'tripwire' && i.p.powered !== 'true' && !this.sched.has(k)) this.tripPress(x, y, z, i, true);
    else if (i.n === 'detector_rail' && i.p.powered !== 'true') this.railCheck(x, y, z, i);
    else if (/_button$/.test(i.n) && !BUTTON_STONE.test(i.n) && i.p.powered !== 'true') this.buttonCheck(x, y, z, i); // деревянная — от стрелы
  }
  /** стрел в коробке (getEntitiesOfClass(AbstractArrow)) */
  arrows: ((b: number[]) => number) | null = null;
  /** ButtonBlock.checkPressed (деревянная): стрела в форме кнопки — нажата и проверка через 30 тиков, нет — отжата */
  private buttonCheck(x: number, y: number, z: number, i: Info) {
    const on = (this.arrows?.(buttonBox(x, y, z, i.p)) ?? 0) > 0;
    if (on !== (i.p.powered === 'true')) this.setState(x, y, z, i, { powered: String(on) });
    if (on) this.schedule(K(x, y, z), 30);
  }
  /** вагонеток в коробке; fill — заполненность первой вагонетки-контейнера (null — такой нет) */
  carts: ((b: number[]) => { count: number, fill: number | null }) | null = null;
  private static railBox = (x: number, y: number, z: number) => [x + .2, y, z + .2, x + .8, y + .8, z + .8]; // DetectorRailBlock.getSearchBB
  /** DetectorRailBlock.checkPressed: есть вагонетка — powered (setBlockAndUpdate), соединённые рельсы узнают, соседи свои и блока под ним;
   *  нажат — проверка снова через 20 тиков; компараторы перечитывают (updateNeighbourForOutputSignal) при каждой проверке */
  private railCheck(x: number, y: number, z: number, i: Info) {
    const was = i.p.powered === 'true', on = (this.carts?.(Redstone.railBox(x, y, z)).count ?? 0) > 0;
    if (on !== was) { const ns = str(i.n, { ...i.p, powered: String(on) }); this.setBlockAndUpdate(x, y, z, ns);
      for (const [X, Y, Z] of railLinks((a, b, c) => this.get(a, b, c) ?? undefined, [x, y, z], ns)) this.queueAt(K(X, Y, Z));
      this.multi(x, y, z); this.multi(x, y - 1, z); }
    if (on) this.schedule(K(x, y, z), 20);
    this.forOutput(x, y, z, this.get(x, y, z));
  }
  /** BasePressurePlateBlock.checkPressed: сила по сущностям на плите (деревянная — любые, каменная — живые, утяжелённые — по числу);
   *  сменилась — флаг 2 и соседи (свои и блока под ней); нажата — проверка снова через 20 тиков (утяжелённые — 10) */
  private plateCheck(x: number, y: number, z: number, i: Info, old: number) {
    const touch = [x + 1 / 16, y, z + 1 / 16, x + 15 / 16, y + .25, z + 15 / 16], cnt = this.entityCount?.(touch, MOBS.test(i.n)) ?? 0;
    const w = i.n === 'light_weighted_pressure_plate' ? 15 : i.n === 'heavy_weighted_pressure_plate' ? 150 : 0;
    const sg = w ? (cnt > 0 ? Math.ceil(Math.fround(Math.fround(Math.min(w, cnt) / w) * 15)) : 0) : cnt > 0 ? 15 : 0;
    if (sg !== old) { this.src = i.n; const ns = str(i.n, w ? { ...i.p, power: String(sg) } : { ...i.p, powered: String(sg > 0) }); this.put(x, y, z, ns); this.changed.add(K(x, y, z)); this.shape(K(x, y, z)); this.multi(x, y, z); this.multi(x, y - 1, z); }
    if (sg > 0) this.schedule(K(x, y, z), w ? 10 : 20);
  }
  /** TripWireBlock.checkPressed: нажата ли — powered (setBlockAndUpdate), крюки пересчитывают; нажата — проверка через 10, отпустили — через 1 */
  private tripPress(x: number, y: number, z: number, i: Info, pressed: boolean) {
    const was = i.p.powered === 'true';
    if (pressed !== was) { const ns = str(i.n, { ...i.p, powered: String(pressed) }); this.setBlockAndUpdate(x, y, z, ns); this.wireSource(x, y, z, ns); }
    if (pressed) this.schedule(K(x, y, z), 10); else if (was) this.schedule(K(x, y, z), 1);
  }
  /** Projectile.onHitBlock → BlockBehaviour.onProjectileHit. Пока: мишень (TargetBlock: сила по расстоянию точки от центра грани, 8 тиков; стрела — 20).
   *  face: 0…5 (−x +x −y +y −z +z), pt — точка попадания */
  /** BigDripleafBlock.setTiltAndScheduleTick: наклон (флаг 2 — соседи не узнают, форма меняется) и тик до следующего: шатается и наполовину — 10, совсем — 100 */
  private tilt(k: string, i: { n: string, p: Record<string, string> }, t: string) {
    if (i.p.tilt !== t) this.setQuiet(k, str(i.n, { ...i.p, tilt: t }));
    const d = t === 'unstable' || t === 'partial' ? 10 : t === 'full' ? 100 : 0; if (d) this.schedule(k, d);
  }
  projectileHit(x: number, y: number, z: number, face: number, pt: number[], arrow = false) {
    const i = this.of(this.get(x, y, z)); if (!i) return;
    if (i.n === 'big_dripleaf') { this.tilt(K(x, y, z), i, 'full'); return; } // попал снаряд — сразу совсем
    if (i.n === 'target') {
      const d = [0, 1, 2].map(a => Math.abs(pt[a] - Math.floor(pt[a]) - .5)), ax = face >> 1, dist = Math.max(...d.filter((_, a) => a !== ax));
      const k = K(x, y, z), strength = Math.max(1, Math.ceil(15 * Math.min(1, Math.max(0, (.5 - dist) / .5))));
      if (!this.sched.has(k)) { this.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, power: String(strength) })); this.schedule(k, arrow ? 20 : 8); }
    }
  }
  /** тик сыпучего блока (песок, гравий…) — падающие блоки (entity/falling.ts) */
  onFall: ((x: number, y: number, z: number, s: string) => void) | null = null;
  /** TNT под сигналом: поджечь (ядро делает сущность и убирает блок) */
  onPrime: ((x: number, y: number, z: number) => void) | null = null;
  /** факел перегорел (levelEvent 1502) */
  onBurnout?: (x: number, y: number, z: number) => void;
  private tickAt(k: string) {
    const [x, y, z] = P(k), i = this.of(this.get(x, y, z)); if (!i) return; const n = i.n, p = i.p; this.src = n; if (this.trace) this.trace(['tick', x, y, z, n]);
    if (FALLING.test(n)) { this.onFall?.(x, y, z, this.get(x, y, z)!); return; }
    if (n === 'dispenser' || n === 'dropper' || n === 'crafter') { this.onDispense?.(x, y, z, this.get(x, y, z)!); return; }
    if (n === 'big_dripleaf') { // BigDripleafBlock.tick: под сигналом — выпрямить; иначе шатается → наполовину → совсем → обратно
      if (this.hasNeighborSignal(x, y, z)) this.tilt(k, i, 'none'); else if (p.tilt === 'unstable') this.tilt(k, i, 'partial'); else if (p.tilt === 'partial') this.tilt(k, i, 'full'); else if (p.tilt === 'full') this.tilt(k, i, 'none');
      return;
    }
    if (n === 'redstone_torch' || n === 'redstone_wall_torch') {
      const sg = this.torchIn(x, y, z, i);
      while (this.toggles.length && this.time - this.toggles[0].t > 60) this.toggles.shift();
      const often = (add: boolean) => { if (add) this.toggles.push({ k, t: this.time }); return this.toggles.filter(t => t.k === k).length >= 8; };
      // гаснет (setBlockAndUpdate — соседи узнают сразу, до проверки выгорания); перегорел — тик через 8 с. Если сосед уже поставил
      // факелу тик (провод от факела вернулся в его блок), второй тик не ставится — факел ждёт обновления рядом (MC-120938, как в игре)
      if (p.lit === 'true') { if (sg) { this.setState(x, y, z, i, { lit: 'false' }); this.drain(); if (often(true)) { this.onBurnout?.(x, y, z); this.schedule(k, 160); } } }
      else if (!sg && !often(false)) this.setState(x, y, z, i, { lit: 'true' });
    } else if (n === 'redstone_lamp') { if (p.lit === 'true' && !this.hasNeighborSignal(x, y, z)) this.setState(x, y, z, i, { lit: 'false' }); }
    else if (n === 'tripwire_hook') this.hookCalc(k, this.get(x, y, z)!, false, true, -1, null);
    else if (n === 'tripwire') { if (p.powered === 'true') { const at = p.attached === 'true', b = at ? [x, y + 1 / 16, z, x + 1, y + 2.5 / 16, z + 1] : [x, y, z, x + 1, y + .5, z + 1]; this.tripPress(x, y, z, i, (this.entityCount?.(b, false) ?? 0) > 0); } } // TripWireBlock.tick
    else if (PLATE.test(n)) { const sg = plateSignal(p); if (sg > 0) this.plateCheck(x, y, z, i, sg); } // BasePressurePlateBlock.tick
    else if (n === 'detector_rail') { if (p.powered === 'true') this.railCheck(x, y, z, i); } // DetectorRailBlock.tick
    else if (n === 'farmland') { if (!farmOk(this.get(x, y + 1, z))) this.setBlockAndUpdate(x, y, z, 'minecraft:dirt'); } // FarmBlock.tick → turnToDirt (ponytail: без подброса сущностей сверху — добавить со сценой)
    else if (n === 'composter') { if (p.level === '7') this.setBlockAndUpdate(x, y, z, str(n, { ...p, level: '8' })); } // ComposterBlock.tick: 7 → 8 (костная мука)
    else if (/_button$/.test(n)) { if (p.powered === 'true') { if (BUTTON_STONE.test(n)) this.setState(x, y, z, i, { powered: 'false' }); else this.buttonCheck(x, y, z, i); } } // ButtonBlock.tick → checkPressed
    else if (n === 'observer') { // мигнул на 2 тика; обновляет только блок сзади и его соседей
      if (p.powered === 'true') this.setQuiet(k, str(n, { ...p, powered: 'false' })); else { this.setQuiet(k, str(n, { ...p, powered: 'true' })); this.schedule(k, 2); }
      const f = p.facing as Dir, back = K(x - D[f][0], y - D[f][1], z - D[f][2]); this.queueAt(back); this.updateAt(back);
    }
    else if (n === 'target') { if (+p.power) this.setBlockAndUpdate(x, y, z, str(n, { ...p, power: '0' })); } // TargetBlock.tick
    else if (n === 'repeater') {
      if (this.locked(x, y, z, i)) return;
      const on = p.powered === 'true', should = this.shouldOn(x, y, z, i);
      if (on && !should) this.setState(x, y, z, i, { powered: 'false' });
      else if (!on) { this.setState(x, y, z, i, { powered: 'true' }); if (!should) this.schedule(k, (+p.delay || 1) * 2, -2); } // короткий импульс растягивается до задержки
    } else if (n === 'comparator') { // refreshOutputState
      const o = this.cmpOut(x, y, z, i), old = this.outOf(k); this.out.set(k, o);
      if (old !== o || p.mode === 'compare') {
        const should = this.shouldOn(x, y, z, i), on = p.powered === 'true';
        if (on !== should) this.setState(x, y, z, i, { powered: String(should) }); else { this.changed.add(k); this.front(x, y, z, p.facing as Dir); }
      }
    }
  }
  private drain() { } // оповещения выполняются сразу (стопка), как в игре — разбирать нечего

  /** правка мира (игрок, вода, огонь): сами клетки и их соседи узнают о смене */
  /** клетки сменились снаружи (правка, вода, рост); old — что было (правка): соседи узнают по правилу и старого, и нового блока
   *  (affectNeighborsAfterRemoval у старого — провод и факел будят соседей соседей). Без old — с запасом: соседи соседей */
  touch(keys: Iterable<string>, old?: Map<string, string | null>) {
    for (const k of keys) {
      const [x, y, z] = P(k), i = this.of(this.get(x, y, z));
      if (i && /_button$/.test(i.n) && i.p.powered === 'true') this.schedule(k, BUTTON_STONE.test(i.n) ? 20 : 30); // нажали — отожмётся сама
      if (i?.n === 'composter' && i.p.level === '7') this.schedule(k, 20); // ComposterBlock.onPlace: на 7 — через 20 тиков костная мука
      const was = old?.get(k), wi = was ? this.of(was) : null;
      // нажали на компаратор (сменили режим — ComparatorBlock.useWithoutItem): флаг 2, выход пересчитывается сразу, сохранённый выход —
      // тот же блок-сущности (не сбрасывается). Соседей сам щелчок не оповещает
      if (i?.n === 'comparator' && wi?.n === 'comparator') { this.shape(k); this.tickAt(k); continue; }
      if (i && i.n === 'repeater' || i?.n === 'comparator') this.out.delete(k);
      this.src = ''; this.queueAt(k); // сама клетка (поставленный провод считает силу, лампа — сигнал…)
      if (!old) this.bump(x, y, z); // без «что было» (вода, рост) — с запасом
      else {
        const now = this.get(x, y, z) || null, wn = wi?.n || '', nn = i?.n || ''; this.src = wn;
        if (wn !== nn) { if (was) this.emit(x, y, z, was, false, old); if (now) this.emit(x, y, z, now, true, old); }
        else if (now && was !== now) { // тот же блок, другое состояние — нажали (рычаг, кнопка, повторитель…)
          if (nn === 'lever' || /_button$/.test(nn)) { this.multi(x, y, z); this.multi(x, y, z); const o = OPP[this.attached(i!)]; this.multi(x + D[o][0], y + D[o][1], z + D[o][2]); this.shape(k); continue; }
          if (nn === 'repeater' || nn === 'comparator') this.front(x, y, z, i!.p.facing as Dir);
          if (nn === 'redstone_torch' || nn === 'redstone_wall_torch') for (const d of DIRS) this.multi(x + D[d][0], y + D[d][1], z + D[d][2]);
        }
        // Level.setBlock: если onPlace сам поменял клетку (крюк записал нить), соседи и формы от этой правки уже не оповещаются
        if ((this.get(x, y, z) || null) !== now) continue;
        this.src = wn; this.multi(x, y, z); this.forOutput(x, y, z, now); // флаг 1: 6 соседей, потом компараторы (у блоков со «счётом»)
      }
      this.shape(k);
      // щёлкнули по проводу (крест ↔ точка, правка одной клетки) — RedstoneWireBlock.updatesOnShapeChange: где связь сменилась, соседи проводящего блока узнают
      if (old?.size === 1 && i?.n === 'redstone_wire' && wi?.n === 'redstone_wire') { this.src = i.n; const con = (v?: string) => (v ?? 'none') !== 'none';
        for (const d of HORIZ) { const X = x + D[d][0], Z = z + D[d][2]; if (con(i.p[d]) !== con(wi.p[d]) && this.conductor(this.get(X, y, Z))) this.multi(X, y, Z, OPP[d] as Dir); } }
    }
    this.drain();
  }
  /** есть ли запланированное (тики нужны, только пока что-то ждёт) */
  get busy() { return this.sched.size > 0 || this.events.length > 0 || this.moving.size > 0; }
  /** тик игры: запланированное на этот тик — по приоритету, потом по порядку постановки */
  /** время идёт и без дел (как время мира): окно выгорания факела (60 тиков) считается от настоящего времени */
  skip(n = 1) { this.time += n; }
  tick() {
    this.time++;
    const due = [...this.sched].filter(([, v]) => v.t <= this.time).sort((a, b) => a[1].t - b[1].t || a[1].pr - b[1].pr || a[1].seq - b[1].seq);
    this.inTicks = true;
    // как LevelTicks: все тики этого тика снимаются из очереди до выполнения — блок, чей тик уже собран, может получить новый
    // (наблюдатель увидел смену перед своим тиком — ещё тик через 2 и раньше своего «погаснуть»; сверено журналом игры, door3-user)
    for (const [k] of due) { this.sched.delete(k); this.thisTick.add(k); }
    // ещё не выполненные тики этого тика (LevelTicks.willTickThisTick): повторитель, компаратор и факел, чей тик уже собран, второй
    // не ставят (наблюдатель и лампа — ставят: они смотрят только очередь, hasScheduledTick). Дверь на летающих машинах
    for (const [k] of due) { this.thisTick.delete(k); this.tickAt(k); this.drain(); }
    // события блоков (поршни) — после запланированных тиков; новые события — в том же тике
    for (let n = 0; this.events.length && n < 10000; n++) { const e = this.events.shift()!; this.evKeys.delete(e.k + '|' + e.type); const i = this.of(this.get(...P(e.k) as [number, number, number])); if (this.trace) this.trace(['event', ...P(e.k), e.n, e.type]); if (i?.n === e.n) { this.trigger(e.k, i, e.type); } this.drain(); this.afterEvent?.(); }
    this.inTicks = false; // ServerLevel.handlingTick: тики и события блоков (runBlockEvents) — внутри, блок-сущности — уже нет
    // движущиеся блоки (PistonMovingBlockEntity.tick): +0,5 за тик; доехал — на следующем тике встаёт на место
    for (const [k, m] of [...this.moving]) { if (this.moving.get(k) !== m) continue; m.last = this.time; m.progressO = m.progress;
      if (m.progressO >= 1) { this.land(k, m, false); this.drain(); } else { this.onPush?.(k, m.moved, m.dir, m.extending, m.source, m.progress, m.progress + .5); m.progress = Math.min(1, m.progress + .5); } }
  }

  // ─── ПОРШНИ (PistonBaseBlock, PistonStructureResolver, PistonHeadBlock, PistonMovingBlockEntity) ──────────────
  private retracting = '';
  private event(k: string, n: string, type: number) { if (this.trace) this.trace(['queue', ...P(k), n, type]); const id = k + '|' + type; if (this.evKeys.has(id)) return; this.evKeys.add(id); this.events.push({ k, n, type }); }
  /** сигнал поршню: со всех сторон, кроме лицевой, и (квазисвязь) — как будто стоит на блок выше */
  private pistonSignal(x: number, y: number, z: number, f: Dir) {
    for (const d of DIRS) if (d !== f && this.hasSignal(x + D[d][0], y + D[d][1], z + D[d][2], d)) return true;
    if (this.hasSignal(x, y, z, 'down')) return true;
    for (const d of DIRS) if (d !== 'down' && this.hasSignal(x + D[d][0], y + 1 + D[d][1], z + D[d][2], d)) return true;
    return false;
  }
  private checkExtend(k: string, x: number, y: number, z: number, i: Info) {
    const f = i.p.facing as Dir, sg = this.pistonSignal(x, y, z, f), ext = i.p.extended === 'true';
    if (sg && !ext) { if (this.resolve(x, y, z, f, true)) this.event(k, i.n, 0); }
    else if (!sg && ext) {
      const m = this.moving.get(K(x + 2 * D[f][0], y + 2 * D[f][1], z + 2 * D[f][2]));
      this.event(k, i.n, m && m.dir === f && m.extending && (m.progress < .5 || m.last === this.time || this.inTicks) ? 2 : 1);
    }
  }
  /** можно ли толкнуть блок s в клетке (x,y,z) в сторону dir (PistonBaseBlock.isPushable) */
  private pushable(s: string | undefined, y: number, dir: Dir, destroy: boolean, conn: Dir) {
    if (y < 0) return false; if (!s) return true; if (dir === 'down' && y === 0) return false;
    const i = this.of(s)!;
    if (i.n === 'piston' || i.n === 'sticky_piston') return i.p.extended !== 'true';
    const r = pushReaction(i.n);
    if (r === 'block') return false; if (r === 'destroy') return destroy; if (r === 'push_only') return dir === conn;
    return !hasEntity(i.n);
  }
  private sticky(s: string | undefined) { const n = this.of(s)?.n; return n === 'slime_block' || n === 'honey_block'; }
  private stick(a: string | undefined, b: string | undefined) { const x = this.of(a)?.n, y = this.of(b)?.n; if (x === 'honey_block' && y === 'slime_block' || x === 'slime_block' && y === 'honey_block') return false; return this.sticky(a) || this.sticky(b); }
  /** что сдвинется и что сломается (PistonStructureResolver); null — не может */
  private resolve(px: number, py: number, pz: number, f: Dir, extending: boolean): { push: number[][], destroy: number[][], dir: Dir } | null {
    const dir = extending ? f : OPP[f], back = OPP[dir], dv = D[dir], bv = D[back], pk = K(px, py, pz);
    const start = extending ? [px + D[f][0], py + D[f][1], pz + D[f][2]] : [px + 2 * D[f][0], py + 2 * D[f][1], pz + 2 * D[f][2]];
    const push: number[][] = [], idx = new Map<string, number>(), destroy: number[][] = [];
    const at = (c: number[]) => this.get(c[0], c[1], c[2]), key = (c: number[]) => K(c[0], c[1], c[2]), add = (c: number[]) => { push.push(c); };
    const indexOf = (c: number[]) => { const k = key(c); for (let i = 0; i < push.length; i++) if (key(push[i]) === k) return i; return -1; };
    const line = (st: number[], d: Dir): boolean => {
      let ns = at(st);
      if (!ns) return true;
      if (!this.pushable(ns, st[1], dir, false, d)) return true;
      if (key(st) === pk) return true;
      if (indexOf(st) >= 0) return true;
      let count = 1; if (count + push.length > 12) return false;
      while (this.sticky(ns)) {
        const c = [st[0] + bv[0] * count, st[1] + bv[1] * count, st[2] + bv[2] * count], prev = ns; ns = at(c);
        if (!ns || !this.stick(prev, ns) || !this.pushable(ns, c[1], dir, false, back) || key(c) === pk) break;
        if (++count + push.length > 12) return false;
      }
      let added = 0;
      for (let i = count - 1; i >= 0; i--) { add([st[0] + bv[0] * i, st[1] + bv[1] * i, st[2] + bv[2] * i]); added++; }
      for (let i = 1; ; i++) {
        const c = [st[0] + dv[0] * i, st[1] + dv[1] * i, st[2] + dv[2] * i], col = indexOf(c);
        if (col > -1) {
          const head = push.slice(0, col), last = push.slice(push.length - added), mid = push.slice(col, push.length - added); push.length = 0; push.push(...head, ...last, ...mid);
          for (let j = 0; j <= col + added; j++) if (this.sticky(at(push[j])) && !branch(push[j])) return false;
          return true;
        }
        ns = at(c); if (!ns) return true;
        if (!this.pushable(ns, c[1], dir, true, dir) || key(c) === pk) return false;
        if (pushReaction(this.of(ns)!.n) === 'destroy') { destroy.push(c); return true; }
        if (push.length >= 12) return false;
        add(c); added++;
      }
    };
    const branch = (c: number[]): boolean => {
      const from = at(c);
      for (const d of DIRS) { if (D[d][0] * dv[0] + D[d][1] * dv[1] + D[d][2] * dv[2] !== 0 || (d === dir || d === back)) continue;
        const n = [c[0] + D[d][0], c[1] + D[d][1], c[2] + D[d][2]]; if (this.stick(at(n), from) && !line(n, d)) return false; }
      return true;
    };
    void idx;
    const first = at(start);
    if (!this.pushable(first, start[1], dir, false, f)) { if (extending && first && pushReaction(this.of(first)!.n) === 'destroy') { destroy.push(start); return { push, destroy, dir }; } return null; }
    if (!line(start, dir)) return null;
    for (let i = 0; i < push.length; i++) if (this.sticky(at(push[i])) && !branch(push[i])) return null;
    return { push, destroy, dir };
  }
  /** сдвинуть (moveBlocks): ломает, переносит в «движущиеся», голову — тоже движущаяся */
  private moveBlocks(px: number, py: number, pz: number, f: Dir, extending: boolean, stickyHead: boolean) {
    const arm = K(px + D[f][0], py + D[f][1], pz + D[f][2]);
    if (!extending && this.of(this.get(...P(arm) as [number, number, number]))?.n === 'piston_head') { const [x, y, z] = P(arm); this.put(x, y, z, null); this.changed.add(arm); }
    const r = this.resolve(px, py, pz, f, extending); if (!r) return false;
    const pd = D[r.dir], keyOf = (c: number[]) => K(c[0], c[1], c[2]);
    const del = new Map<string, string>(); const states = r.push.map(c => this.get(c[0], c[1], c[2])!);
    r.push.forEach((c, i) => del.set(keyOf(c), states[i]));
    const gone = r.destroy.map(c => this.get(c[0], c[1], c[2]));
    for (let i = r.destroy.length - 1; i >= 0; i--) { const c = r.destroy[i]; this.onBreak?.(c[0], c[1], c[2], gone[i]!); this.put(c[0], c[1], c[2], null); this.changed.add(keyOf(c)); } // роняет добычу и ломается (флаг 18 — без обновлений)
    // сдвигаемые блоки — moving_piston обычного типа, рука — по поршню (PistonBaseBlock.moveBlocks)
    const view = str('moving_piston', { facing: f, type: stickyHead ? 'sticky' : 'normal' }), viewMoved = str('moving_piston', { facing: f, type: 'normal' });
    for (let i = r.push.length - 1; i >= 0; i--) {
      const c = r.push[i], t = [c[0] + pd[0], c[1] + pd[1], c[2] + pd[2]], tk = keyOf(t); del.delete(tk);
      const ot = this.get(t[0], t[1], t[2]); this.put(t[0], t[1], t[2], states[i]); this.changed.add(tk);
      this.moving.set(tk, { view: viewMoved, moved: states[i], dir: f, extending, source: false, progress: 0, progressO: 0, last: -1 }); // в игре клетка сразу moving_piston (setBlock 68)
      this.removedByPiston(tk, ot); this.shapeSupport(tk); // setBlock(324): сосед без опоры (веер на слизи) ломается сразу — дюп TNT
    }
    if (extending) {
      const head = str('piston_head', { facing: f, short: 'false', type: stickyHead ? 'sticky' : 'normal' }), [x, y, z] = P(arm);
      del.delete(arm); const oa = this.get(x, y, z); this.put(x, y, z, head); this.changed.add(arm);
      this.moving.set(arm, { view, moved: head, dir: f, extending: true, source: true, progress: 0, progressO: 0, last: -1 }); this.removedByPiston(arm, oa); this.shapeSupport(arm); // setBlock(324): формы соседей — с опорой
    }
    for (const k of del.keys()) { const [x, y, z] = P(k), ok = this.get(x, y, z); this.put(x, y, z, null); this.changed.add(k); this.removedByPiston(k, ok); }
    for (const k of del.keys()) this.shape(k);
    // сломанное: affectNeighborsAfterRemoval (кнопка, рычаг, провод, факел… — как при правке снаружи), потом соседи клетки
    for (let i = r.destroy.length - 1; i >= 0; i--) { const c = r.destroy[i]; this.emit(c[0], c[1], c[2], gone[i], false); this.updateAt(keyOf(c)); }
    for (let i = r.push.length - 1; i >= 0; i--) { this.src = this.of(states[i])!.n; this.updateAt(keyOf(r.push[i])); }
    this.src = 'piston_head'; if (extending) this.updateAt(arm);
    return true;
  }
  /** клетку занимает движущийся блок или она пустеет (setBlock с флагом 64 «сдвинут поршнем»): у старого блока срабатывает
   *  affectNeighborsAfterRemoval — горящий наблюдатель, который ещё ждёт своего «погаснуть», оповещает то, что перед ним
   *  (ObserverBlock): иначе блок, который он питал, так и остаётся под сигналом (дверь 6×6 — провод на камне) */
  private removedByPiston(k: string, old: string | undefined) {
    const i = this.of(old);
    if (i?.n === 'observer' && i.p.powered === 'true' && this.sched.has(k)) { this.src = 'observer'; const [x, y, z] = P(k); this.front(x, y, z, i.p.facing as Dir); }
  }

  /** движущийся блок встал на место (tick) или его остановили (finalTick: основание при втягивании — пусто) */
  private land(k: string, m: Moving, final: boolean) {
    this.moving.delete(k); const [x, y, z] = P(k); this.src = 'moving_piston';
    let s: string | null = final && m.source ? null : m.moved;
    if (s && !final) { const i = this.of(s)!; if (i.p.waterlogged === 'true') s = str(i.n, { ...i.p, waterlogged: 'false' }); }
    // updateFromNeighbourShapes: приехавший блок заново смотрит на соседей — сдвинутый наблюдатель срабатывает (на этом летают машины)
    if (s && !(final && m.source)) { const i = this.of(s)!; if (i.n === 'observer' && i.p.powered !== 'true') this.schedule(k, 2);
      // ObserverBlock.onPlace: приехал горящим, а своего «погаснуть» здесь нет — гаснет сразу (флаг 18) и оповещает то, что перед ним;
      // состояние сменилось внутри setBlock — тогда сам setBlock соседей и формы уже не оповещает, остаётся neighborChanged клетки
      else if (i.n === 'observer' && !this.sched.has(k)) { const off = str(i.n, { ...i.p, powered: 'false' }), f = i.p.facing as Dir, back = K(x - D[f][0], y - D[f][1], z - D[f][2]);
        this.put(x, y, z, off); this.changed.add(k); this.src = 'observer'; this.queueAt(back); this.updateAt(back); this.src = 'moving_piston'; this.queueAt(k); return; } }
    this.put(x, y, z, s); this.changed.add(k); this.shape(k); this.updateAt(k); this.queueAt(k);
  }
  private finalTick(k: string) { const m = this.moving.get(k); if (m && m.progressO < 1) this.land(k, m, true); }
  /** blockEvent поршня (triggerEvent) */
  private trigger(k: string, i: Info, type: number) {
    this.src = i.n; const [x, y, z] = P(k), f = i.p.facing as Dir, sticky = i.n === 'sticky_piston', sg = this.pistonSignal(x, y, z, f);
    if (sg && type !== 0) { this.setQuiet(k, str(i.n, { ...i.p, extended: 'true' })); return; }
    if (!sg && type === 0) return;
    if (type === 0) {
      if (!this.moveBlocks(x, y, z, f, true, sticky)) return;
      // соседи узнают о сдвиге ещё внутри moveBlocks, пока поршень не выдвинут (в игре оповещения сразу, EXTENDED ставится после):
      // сам поршень, потерявший сигнал вместе с увезённым блоком, втянется только по следующему обновлению (детектор обновлений)
      this.drain();
      this.put(x, y, z, str(i.n, { ...i.p, extended: 'true' })); this.changed.add(k); this.shape(k); this.updateAt(k);
      return;
    }
    const arm = K(x + D[f][0], y + D[f][1], z + D[f][2]);
    // голова доезжает (finalTick: воздух, флаг 3): основание ещё выдвинуто и ставит себе событие — но не ломается (ломает только снятая голова-блок)
    this.retracting = k; this.finalTick(arm); this.retracting = '';
    // основание само становится движущимся (втягивается 2 тика)
    const base = str(i.n, { ...i.p, extended: 'false' });
    this.put(x, y, z, base); this.changed.add(k);
    this.moving.set(k, { view: str('moving_piston', { facing: f, type: sticky ? 'sticky' : 'normal' }), moved: base, dir: f, extending: false, source: true, progress: 0, progressO: 0, last: -1 });
    this.updateAt(k); this.shape(k);
    const removeArm = () => { const [ax, ay, az] = P(arm); if (!this.get(ax, ay, az)) return; this.put(ax, ay, az, null); this.changed.add(arm); this.shapeSupport(arm); this.updateAt(arm); }; // removeBlock: формы соседей — с опорой
    if (sticky) {
      const two = K(x + 2 * D[f][0], y + 2 * D[f][1], z + 2 * D[f][2]), tm = this.moving.get(two); let piece = false;
      if (tm && tm.dir === f && tm.extending) { this.finalTick(two); piece = true; }
      if (!piece) {
        const ms = this.get(...P(two) as [number, number, number]), mi = this.of(ms);
        if (type !== 1 || !ms || !this.pushable(ms, P(two)[1], OPP[f], false, f) || (pushReaction(mi!.n) !== 'normal' && mi!.n !== 'piston' && mi!.n !== 'sticky_piston')) removeArm();
        else this.moveBlocks(x, y, z, f, false, true);
      }
    } else removeArm();
  }
  /** что поменялось с прошлого раза (перерисовать, сохранить) */
  /** после каждого события блока: снаружи — опора и вид от соседей (в игре — сразу в setBlock), новые события — в этом же тике */
  afterEvent: (() => void) | null = null;
  take() { const c = [...this.changed]; this.changed.clear(); return c; }
  /** запланированное — в сохранение (LevelChunkTicks.pack: через сколько тиков, важность, по порядку) и всё, что ещё идёт: блоки в пути, события поршней, выходы компараторов, перегорающие факелы */
  save() {
    return { sched: [...this.sched].sort((a, b) => a[1].seq - b[1].seq).map(([k, v]) => [k, v.t - this.time, v.pr] as [string, number, number]), toggles: this.toggles.map(t => [t.k, t.t - this.time] as [string, number]),
      out: [...this.out], moving: [...this.moving].map(([k, m]) => [k, { ...m, last: m.last - this.time }] as [string, Moving]), events: this.events.map(e => ({ ...e })) };
  }
  restore(s: ReturnType<Redstone['save']>) {
    for (const [k, d, pr] of s.sched) this.sched.set(k, { t: this.time + d, pr, seq: this.seq++ });
    this.toggles = s.toggles.map(([k, d]) => ({ k, t: this.time + d })); this.out = new Map(s.out); for (const [k, m] of s.moving) this.moving.set(k, { ...m, last: this.time + m.last });
    for (const e of s.events) { this.events.push(e); this.evKeys.add(e.k + '|' + e.type); }
  }
  clear() { this.sched.clear(); this.thisTick.clear(); this.out.clear(); this.toggles.length = 0; this.moving.clear(); this.events.length = 0; this.evKeys.clear(); }
}

// ─── СОЕДИНЕНИЕ ПРОВОДА (RedstoneWireBlock: getConnectionState, getConnectingSide, updateShape) ─────────
// источники сигнала (isSignalSource): к ним провод тянется с любой стороны; повторитель — только вдоль своей оси, наблюдатель — только сзади
const SOURCE = /^(redstone_wire|redstone_torch|redstone_wall_torch|lever|[a-z_]+_button|[a-z_]+_pressure_plate|redstone_block|comparator|repeater|observer|target|daylight_detector|tripwire_hook|trapped_chest|detector_rail|lightning_rod|(waxed_)?((exposed|weathered|oxidized)_)?lightning_rod|lectern|jukebox|sculk_sensor|calibrated_sculk_sensor)$/;
/** провод тянется к блоку s (направление — от провода к нему; null — сверху или снизу: тогда только к проводу) */
/** getAnalogOutputSignal блоков, где число — в состоянии; контейнеры (сундук, воронка, бочка…) и блоки со «счётом» в блок-сущности
 *  у нас пока без предметов — 0, как пустые (предметы — Э6); null — блок числа не даёт (hasAnalogOutputSignal = false) */
/** у этих число — заполненность слотов (AbstractContainerMenu.getRedstoneSignalFromBlockEntity) */
/** нажимные плиты; каменные — только от живых (BlockSetType: MOBS) */
const PLATE = /_pressure_plate$/, MOBS = /^(stone|polished_blackstone)_pressure_plate$/;
const plateSignal = (p: Record<string, string>) => p.power !== undefined ? +p.power || 0 : p.powered === 'true' ? 15 : 0;
/** сыпучие блоки (FallingBlock) — их тик через 2 после постановки или смены соседа */
const CONNECTS = /(_wall|_fence|_pane|_bars|_stairs)$/;
const FALLING = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|[a-z_]+_concrete_powder|anvil|chipped_anvil|damaged_anvil|dragon_egg)$/;
/** деревянные полки (WOODEN_SHELVES) */
const SHELF = /^[a-z_]+_shelf$/;
const FILLS = /^(chest|trapped_chest|(waxed_)?((exposed|weathered|oxidized)_)?copper_chest|barrel|hopper|dispenser|dropper|furnace|blast_furnace|smoker|brewing_stand)$|(^|_)shulker_box$/;
/** эти блоки, уходя, будят компараторы (updateNeighboursAfterDestroy) */
const CONTAINER = new RegExp(FILLS.source + '|^(crafter|jukebox|decorated_pot|chiseled_bookshelf|creaking_heart)$|' + SHELF.source);
function analogOf(s: string | undefined): number | null {
  if (!s) return null; const { name: n, props: p } = parse(s);
  if (/(^|_)copper_bulb$/.test(n)) return p.lit === 'true' ? 15 : 0;
  if (n === 'cake') return (7 - (+p.bites || 0)) * 2;
  if (/candle_cake$/.test(n)) return 14;
  if (n === 'composter' || n === 'cauldron' || n === 'water_cauldron' || n === 'powder_snow_cauldron') return +p.level || 0;
  if (n === 'lava_cauldron') return 3;
  if (n === 'respawn_anchor') return Math.floor((+p.charges || 0) / 4 * 15);
  if (n === 'end_portal_frame') return p.eye === 'true' ? 15 : 0;
  if (n === 'beehive' || n === 'bee_nest') return +p.honey_level || 0;
  if (/copper_golem_statue$/.test(n)) return ['standing', 'sitting', 'running', 'star'].indexOf(p.copper_golem_pose) + 1 || 1;
  if (/^(chest|trapped_chest|(waxed_)?((exposed|weathered|oxidized)_)?copper_chest|barrel|hopper|dispenser|dropper|furnace|blast_furnace|smoker|brewing_stand|jukebox|lectern|chiseled_bookshelf|decorated_pot|crafter|command_block|chain_command_block|repeating_command_block|sculk_sensor|calibrated_sculk_sensor|creaking_heart|detector_rail|shelf)$|_shulker_box$|^shulker_box$|_shelf$/.test(n)) return 0;
  return null;
}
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
/** RedStoneWireBlock.getConnectingSide: вбок, вверх по блоку или нет */
function wireSide(get: (dx: number, dy: number, dz: number) => string | undefined, full: (s: string) => boolean, d: Dir, canUp: boolean): string {
  const [a, , c] = D[d], rel = get(a, 0, c);
  if (canUp) { const placeable = !!rel && (/_trapdoor$/.test(parse(rel).name) || sturdyTop(rel) || parse(rel).name === 'hopper');
    if (placeable && wireTo(get(a, 1, c), null)) return faceFull(rel, OPP[d]) ? 'up' : 'side'; }
  return !wireTo(rel, d) && (conductorOf(rel, full) || !wireTo(get(a, -1, c), null)) ? 'none' : 'side';
}
/** RedStoneWireBlock.getConnectionState: все стороны заново; одна связь или ни одной — линия через клетку; была точкой и осталась — точка */
function wireConn(power: string, wasDot: boolean, get: (dx: number, dy: number, dz: number) => string | undefined, full: (s: string) => boolean) {
  const canUp = !conductorOf(get(0, 1, 0), full), now: Record<string, string> = { power };
  for (const d of ['north', 'east', 'south', 'west'] as Dir[]) now[d] = wireSide(get, full, d, canUp);
  const c = (d: string) => now[d] !== 'none';
  if (wasDot && !c('north') && !c('east') && !c('south') && !c('west')) return str('redstone_wire', now);
  const ns = !c('north') && !c('south'), ew = !c('east') && !c('west');
  if (ns) { if (!c('west')) now.west = 'side'; if (!c('east')) now.east = 'side'; }
  if (ew) { if (!c('north')) now.north = 'side'; if (!c('south')) now.south = 'side'; }
  return str('redstone_wire', now);
}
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
