// Фундамент ядра (Э3, docs/core-plan.md): мир, как его меняет игра — Level.setBlock с флагами, оповещения соседей
// и обновления форм по стопке игры (CollectingNeighborUpdater), лимиты, правка как /fill; тики (запланированные, случайные),
// события блоков и тик мира в порядке игры (ServerLevel.tick). Всё на числах: состояние — номер
// в палитре мира (World.pal), клетка — x, y, z. Блок — набор реакций (Behaviour); у «камня» реакций нет — для него
// оповещение — пустой вызов. Реакции блоков переезжают сюда в Э4–Э5; здесь — только устройство.
// Правила и числа — из кода игры (Level, LevelChunk, NeighborUpdater, CollectingNeighborUpdater, Block, FillCommand); код не перенесён.
import { World } from './world.ts';
import { info, FLAG } from './game.ts';
import { fluidOf, stateOf } from './fluid.ts';
import { LevelTicks, type Saved } from './ticks.ts';

/** флаги setBlock — как Block.UPDATE_* в игре */
export const UPDATE = {
  NEIGHBORS: 1, CLIENTS: 2, INVISIBLE: 4, IMMEDIATE: 8, KNOWN_SHAPE: 16, SUPPRESS_DROPS: 32, MOVE_BY_PISTON: 64,
  SKIP_SHAPE_UPDATE_ON_WIRE: 128, SKIP_BLOCK_ENTITY_SIDEEFFECTS: 256, SKIP_ON_PLACE: 512,
  NONE: 260, ALL: 3, ALL_IMMEDIATE: 11, SKIP_ALL_SIDEEFFECTS: 816,
} as const;
/** сколько раз форма может передаться дальше от одной правки (Block.UPDATE_LIMIT) */
export const UPDATE_LIMIT = 512;
/** оповещений за одну цепочку — не больше (SharedConstants.MAX_CHAINED_NEIGHBOR_UPDATES), остальные пропускаются */
export const MAX_CHAINED = 1_000_000;

// стороны — номерами, как Direction.ordinal() в игре; противоположная — d ^ 1
export const DOWN = 0, UP = 1, NORTH = 2, SOUTH = 3, WEST = 4, EAST = 5;
export const DIR_NAME = ['down', 'up', 'north', 'south', 'west', 'east'];
export const DX = [0, 0, 0, 0, -1, 1], DY = [-1, 1, 0, 0, 0, 0], DZ = [0, 0, -1, 1, 0, 0];
/** порядок оповещения соседей (NeighborUpdater.UPDATE_ORDER): З, В, низ, верх, С, Ю */
export const UPDATE_ORDER = [WEST, EAST, DOWN, UP, NORTH, SOUTH];
/** порядок обновления форм (BlockBehaviour.UPDATE_SHAPE_ORDER): З, В, С, Ю, низ, верх */
export const SHAPE_ORDER = [WEST, EAST, NORTH, SOUTH, DOWN, UP];
/** по горизонтали (Direction.Plane.HORIZONTAL): С, В, Ю, З */
export const HORIZONTAL = [NORTH, EAST, SOUTH, WEST];

/** реакции блока — те, что игра вызывает из Level (имена — как в BlockBehaviour). Нет реакции — как у Block: ничего не делать */
export interface Behaviour {
  /** форма после смены соседа в стороне dir; вернуть номер нового состояния (то же — без изменений, 0 — разрушиться) */
  updateShape?(L: Level, x: number, y: number, z: number, state: number, dir: number, nx: number, ny: number, nz: number, nstate: number): number;
  /** сосед сменился (src — имя блока, от которого пришло оповещение) */
  neighborChanged?(L: Level, x: number, y: number, z: number, state: number, src: string, moved: boolean): void;
  onPlace?(L: Level, x: number, y: number, z: number, state: number, old: number, moved: boolean): void;
  affectNeighborsAfterRemoval?(L: Level, x: number, y: number, z: number, state: number, moved: boolean): void;
  updateIndirectNeighbourShapes?(L: Level, x: number, y: number, z: number, state: number, flags: number, limit: number): void;
  /** запланированный тик (scheduleTick) */
  tick?(L: Level, x: number, y: number, z: number, state: number): void;
  /** случайный тик — только у состояний с флагом randomTick (из игры) */
  randomTick?(L: Level, x: number, y: number, z: number, state: number): void;
  /** событие блока (blockEvent → triggerEvent): поршень, сундук, нота */
  triggerEvent?(L: Level, x: number, y: number, z: number, state: number, a: number, b: number): boolean;
}
/** реакции жидкости (Fluid): тип — 'water', 'flowing_water', 'lava', 'flowing_lava' */
export interface FluidBehaviour {
  tick?(L: Level, x: number, y: number, z: number, state: number): void;
  randomTick?(L: Level, x: number, y: number, z: number, state: number): void;
}
export const FLUID_BEHAVIOUR = new Map<string, FluidBehaviour>();
/** приоритеты тиков (TickPriority): меньше — раньше */
export const PRIORITY = { EXTREMELY_HIGH: -3, VERY_HIGH: -2, HIGH: -1, NORMAL: 0, LOW: 1, VERY_LOW: 2, EXTREMELY_LOW: 3 } as const;
/** тиков за тик мира — не больше (ServerLevel.tick: blockTicks.tick(…, 65536, …)) */
export const MAX_TICKS = 65536;
const RANDOM_FLUID = new Set(['lava', 'flowing_lava']); // LavaFluid.isRandomlyTicking
/** реакции по имени блока (без minecraft:) — заполняются в Э4–Э5 */
export const BEHAVIOUR = new Map<string, Behaviour>();

const RAIL = new Set(['rail', 'powered_rail', 'detector_rail', 'activator_rail']); // BaseRailBlock: соседей оповещает и при смене только состояния

/** запись вызовов реакций — для сверки с игрой (MF-GameDump записывает то же самое): n — сосед сменился, s — форма */
export type Trace = ['n', number, number, number, string] | ['s', number, number, number, string];

// оповещения в стопке — как записи CollectingNeighborUpdater: run() — сделать следующий шаг; false — запись закончилась
interface Upd { run(L: Level): boolean }
class ShapeUpd implements Upd {
  dir: number; ns: number; x: number; y: number; z: number; nx: number; ny: number; nz: number; flags: number; limit: number;
  constructor(dir: number, ns: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, flags: number, limit: number) {
    this.dir = dir; this.ns = ns; this.x = x; this.y = y; this.z = z; this.nx = nx; this.ny = ny; this.nz = nz; this.flags = flags; this.limit = limit;
  }
  run(L: Level) { L.executeShapeUpdate(this.dir, this.x, this.y, this.z, this.nx, this.ny, this.nz, this.ns, this.flags, this.limit); return false; }
}
class SimpleUpd implements Upd { // состояние берётся в момент выполнения
  x: number; y: number; z: number; src: string;
  constructor(x: number, y: number, z: number, src: string) { this.x = x; this.y = y; this.z = z; this.src = src; }
  run(L: Level) { L.executeUpdate(L.w.idAt(this.x, this.y, this.z), this.x, this.y, this.z, this.src, false); return false; }
}
class FullUpd implements Upd { // состояние — то, что было при постановке
  s: number; x: number; y: number; z: number; src: string; moved: boolean;
  constructor(s: number, x: number, y: number, z: number, src: string, moved: boolean) { this.s = s; this.x = x; this.y = y; this.z = z; this.src = src; this.moved = moved; }
  run(L: Level) { L.executeUpdate(this.s, this.x, this.y, this.z, this.src, this.moved); return false; }
}
class MultiUpd implements Upd { // 6 соседей по UPDATE_ORDER (кроме skip) — по одному за шаг: между шагами успевает выполниться всё, что они вызвали
  i = 0; x: number; y: number; z: number; src: string; skip: number;
  constructor(x: number, y: number, z: number, src: string, skip: number) { this.x = x; this.y = y; this.z = z; this.src = src; this.skip = skip; if (UPDATE_ORDER[0] === skip) this.i++; }
  run(L: Level) {
    const d = UPDATE_ORDER[this.i++], x = this.x + DX[d], y = this.y + DY[d], z = this.z + DZ[d];
    L.executeUpdate(L.w.idAt(x, y, z), x, y, z, this.src, false);
    if (this.i < 6 && UPDATE_ORDER[this.i] === this.skip) this.i++;
    return this.i < 6;
  }
}

export class Level {
  /** что поменялось (old → now): ядро отдаёт это главному потоку (sendBlockUpdated в игре) */
  onChange: ((x: number, y: number, z: number, old: number, now: number) => void) | null = null;
  trace: ((t: Trace) => void) | null = null;
  // стопка оповещений (CollectingNeighborUpdater): верх — конец массива
  private stack: Upd[] = []; private added: Upd[] = []; private count = 0;
  // по номеру состояния: имя блока и реакции (палитра мира только растёт — номера не меняются)
  private names: string[] = []; private behs: (Behaviour | null | undefined)[] = []; private fl: number[] = [];

  readonly w: World;
  // тики: время мира, очереди блоков и жидкостей, общий номер постановки (Level.subTickCount)
  time = 0; private sub = 0;
  readonly blockTicks = new LevelTicks(); readonly fluidTicks = new LevelTicks();
  randomTickSpeed = 3; // правило игры random_tick_speed
  private events = new Map<string, [number, number, number, string, number, number]>(); // события блоков: без повторов, по порядку
  private randValue = 0x2545f491; private seed = 0x9e3779b9; // getBlockRandomPos (как Level.randValue) и простой случайный ряд
  // то, что ещё не переехало в Level (Э4–Э8): погода, снег и лёд, сущности, блок-сущности — зовутся в своём месте тика
  onWeather: (() => void) | null = null;
  onPrecipitation: ((x: number, z: number) => void) | null = null;
  onEntities: (() => void) | null = null;
  onBlockEntities: (() => void) | null = null;
  // старые части ядра (свои очереди редстоуна, воды, роста) — зовутся там, где в игре их тики, пока не переехали на тики Level (Э4–Э5)
  onBlockTicks: (() => void) | null = null;
  onFluidTicks: (() => void) | null = null;
  /** журнал тиков жидкостей для сверки со сценой (MF_TRACE) */
  ftrace?: (e: (string | number)[]) => void;
  onChunks: (() => void) | null = null;
  /** тик блока или жидкости без реакции в таблице — старым частям ядра (вода, огонь), пока не переехали в BEHAVIOUR */
  onBlockTick: ((x: number, y: number, z: number, type: string) => void) | null = null;
  onFluidTick: ((x: number, y: number, z: number, type: string) => void) | null = null;
  private ft: (string | null)[] = [];

  constructor(w: World) { this.w = w; w.countTicking(id => (this.flags(id) & FLAG.randomTick) !== 0); }

  // ─── что за состояние ────────────────────────────────────────────────
  /** имя блока без minecraft: и свойств; 0 — air */
  block(s: number) {
    let n = this.names[s];
    if (n === undefined) { const t = this.w.pal[s] || ''; const b = t.indexOf('['), c = t.startsWith('minecraft:') ? 10 : 0; n = this.names[s] = t ? t.slice(c, b < 0 ? t.length : b) : 'air'; }
    return n;
  }
  beh(s: number) { let b = this.behs[s]; if (b === undefined) b = this.behs[s] = BEHAVIOUR.get(this.block(s)) ?? null; return b; }
  /** флаги игры (FLAG); чужой блок — 0 (воздух — air) */
  flags(s: number) { let f = this.fl[s]; if (f === undefined) f = this.fl[s] = s ? info(this.w.pal[s])?.flags ?? 0 : FLAG.air; return f; }
  isAir(s: number) { return !s || (this.flags(s) & FLAG.air) !== 0; }
  /** состояние по строке (вход ядра) */
  id(state: string | null) { return state ? this.w.id(state) : 0; }
  get(x: number, y: number, z: number) { return this.w.idAt(x, y, z); }

  // ─── Level.setBlock ──────────────────────────────────────────────────
  /** поставить состояние s в клетку (как Level.setBlock): false — ничего не поменялось */
  setBlock(x: number, y: number, z: number, s: number, flags: number = UPDATE.ALL, limit = UPDATE_LIMIT): boolean {
    if (y < this.w.min || y > this.w.max) return false; // за пределами мира
    // LevelChunk.setBlockState
    const old = this.w.idAt(x, y, z); if (old === s) return false;
    this.w.setId(x, y, z, s);
    const nb = this.block(s), changed = this.block(old) !== nb, moved = (flags & UPDATE.MOVE_BY_PISTON) !== 0;
    // блок-сущность (снять при смене блока) — Э6
    if ((changed || RAIL.has(nb)) && ((flags & UPDATE.NEIGHBORS) || moved)) this.beh(old)?.affectNeighborsAfterRemoval?.(this, x, y, z, old, moved);
    if (this.block(this.w.idAt(x, y, z)) !== nb) return false; // уход старого блока уже поменял клетку
    if (!(flags & UPDATE.SKIP_ON_PLACE)) this.beh(s)?.onPlace?.(this, x, y, z, s, old, moved);
    // Level.setBlock: дальше — только если в клетке всё ещё то, что ставили
    if (this.w.idAt(x, y, z) === s) {
      this.onChange?.(x, y, z, old, s);
      if (flags & UPDATE.NEIGHBORS) {
        this.updateNeighborsAt(x, y, z, this.block(old));
        if (this.flags(s) & FLAG.analog) this.updateNeighbourForOutputSignal(x, y, z, nb);
      }
      if (!(flags & UPDATE.KNOWN_SHAPE) && limit > 0) {
        const f = flags & ~(UPDATE.NEIGHBORS | UPDATE.SUPPRESS_DROPS);
        this.beh(old)?.updateIndirectNeighbourShapes?.(this, x, y, z, old, f, limit - 1);
        this.updateNeighbourShapes(x, y, z, s, f, limit - 1);
        this.beh(s)?.updateIndirectNeighbourShapes?.(this, x, y, z, s, f, limit - 1);
      }
    }
    return true;
  }
  /** блок сломан с добычей (Core) */
  onDrop?: (x: number, y: number, z: number, s: string) => void;
  /** убрать блок — на его месте остаётся его жидкость (Level.removeBlock) */
  removeBlock(x: number, y: number, z: number, moved = false) { return this.setBlock(x, y, z, this.fluidBlock(this.w.idAt(x, y, z)), UPDATE.ALL | (moved ? UPDATE.MOVE_BY_PISTON : 0)); }
  /** сломать блок (Level.destroyBlock): добыча (drop), потом замена на жидкость или воздух */
  destroyBlock(x: number, y: number, z: number, drop = true, limit = UPDATE_LIMIT) {
    const s = this.w.idAt(x, y, z); if (this.isAir(s)) return false;
    if (drop) this.onDrop?.(x, y, z, this.w.pal[s]);
    return this.setBlock(x, y, z, this.fluidBlock(s), UPDATE.ALL, limit);
  }
  /** FluidState.createLegacyBlock: вода в блоке (залитая ступенька, ламинария) → вода-источник; течение → вода своего уровня; нет жидкости → воздух */
  fluidBlock(s: number) { const f = s ? fluidOf(this.w.pal[s]) : null; return f ? this.w.id(stateOf(f)) : 0; }
  /** Block.updateOrDestroy: форма поменялась — поставить, стала воздухом — сломать */
  updateOrDestroy(cur: number, ns: number, x: number, y: number, z: number, flags: number, limit = UPDATE_LIMIT) {
    if (ns === cur) return;
    if (this.isAir(ns)) this.destroyBlock(x, y, z, !(flags & UPDATE.SUPPRESS_DROPS), limit);
    else this.setBlock(x, y, z, ns, flags & ~UPDATE.SUPPRESS_DROPS, limit);
  }

  // ─── оповещения ──────────────────────────────────────────────────────
  updateNeighborsAt(x: number, y: number, z: number, src: string) { this.addAndRun(new MultiUpd(x, y, z, src, -1)); }
  updateNeighborsAtExceptFromFacing(x: number, y: number, z: number, src: string, skip: number) { this.addAndRun(new MultiUpd(x, y, z, src, skip)); }
  /** оповестить одну клетку (состояние — на момент выполнения) */
  neighborChanged(x: number, y: number, z: number, src: string) { this.addAndRun(new SimpleUpd(x, y, z, src)); }
  /** оповестить одну клетку с известным состоянием */
  neighborChangedState(s: number, x: number, y: number, z: number, src: string, moved = false) { this.addAndRun(new FullUpd(s, x, y, z, src, moved)); }
  /** форма соседа: клетка x,y,z узнаёт, что в стороне dir теперь ns (Level.neighborShapeChanged) */
  neighborShapeChanged(dir: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, ns: number, flags: number, limit: number) {
    this.addAndRun(new ShapeUpd(dir, ns, x, y, z, nx, ny, nz, flags, limit));
  }
  /** BlockState.updateNeighbourShapes: 6 соседей по SHAPE_ORDER узнают новое состояние s */
  updateNeighbourShapes(x: number, y: number, z: number, s: number, flags: number, limit = UPDATE_LIMIT) {
    for (const d of SHAPE_ORDER) this.neighborShapeChanged(d ^ 1, x + DX[d], y + DY[d], z + DZ[d], x, y, z, s, flags, limit);
  }
  /** Level.updateNeighbourForOutputSignal: компараторы рядом (и за проводящим блоком) узнают, что сменился блок с выходом для компаратора */
  updateNeighbourForOutputSignal(x: number, y: number, z: number, src: string) {
    for (const d of HORIZONTAL) {
      let X = x + DX[d], Z = z + DZ[d], s = this.w.idAt(X, y, Z);
      if (this.block(s) === 'comparator') this.neighborChangedState(s, X, y, Z, src);
      else if (this.flags(s) & FLAG.conductor) { X += DX[d]; Z += DZ[d]; s = this.w.idAt(X, y, Z); if (this.block(s) === 'comparator') this.neighborChangedState(s, X, y, Z, src); }
    }
  }
  /** реакция на смену формы соседа (BlockState.updateShape) */
  updateShape(s: number, x: number, y: number, z: number, dir: number, nx: number, ny: number, nz: number, ns: number) {
    this.trace?.(['s', x, y, z, DIR_NAME[dir]]);
    const f = this.beh(s)?.updateShape; return f ? f(this, x, y, z, s, dir, nx, ny, nz, ns) : s;
  }
  /** Block.updateFromNeighbourShapes: состояние, подогнанное под 6 соседей (перед установкой, как /fill) */
  updateFromNeighbourShapes(s: number, x: number, y: number, z: number) {
    for (const d of SHAPE_ORDER) { const X = x + DX[d], Y = y + DY[d], Z = z + DZ[d]; s = this.updateShape(s, x, y, z, d, X, Y, Z, this.w.idAt(X, Y, Z)); }
    return s;
  }
  /** NeighborUpdater.executeShapeUpdate */
  executeShapeUpdate(dir: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, ns: number, flags: number, limit: number) {
    const cur = this.w.idAt(x, y, z);
    if ((flags & UPDATE.SKIP_SHAPE_UPDATE_ON_WIRE) && this.block(cur) === 'redstone_wire') return;
    this.updateOrDestroy(cur, this.updateShape(cur, x, y, z, dir, nx, ny, nz, ns), x, y, z, flags, limit);
  }
  /** NeighborUpdater.executeUpdate → BlockState.handleNeighborChanged */
  executeUpdate(s: number, x: number, y: number, z: number, src: string, moved: boolean) {
    this.trace?.(['n', x, y, z, src]);
    this.beh(s)?.neighborChanged?.(this, x, y, z, s, src, moved);
  }

  // стопка (CollectingNeighborUpdater): первое оповещение запускает разбор; всё, что добавилось во время шага, выполняется
  // раньше следующего шага того же оповещения (в глубину), в порядке добавления
  private addAndRun(u: Upd) {
    const running = this.count > 0, tooMany = this.count >= MAX_CHAINED;
    this.count++;
    if (!tooMany) (running ? this.added : this.stack).push(u);
    if (!running) this.runUpdates();
  }
  private runUpdates() {
    const st = this.stack, ad = this.added;
    try {
      while (st.length || ad.length) {
        for (let i = ad.length - 1; i >= 0; i--) st.push(ad[i]);
        ad.length = 0;
        const next = st[st.length - 1];
        while (!ad.length) if (!next.run(this)) { st.pop(); break; }
      }
    } finally { st.length = 0; ad.length = 0; this.count = 0; }
  }

  // ─── тики ────────────────────────────────────────────────────────────
  /** тип жидкости в состоянии (FluidState.getType): источник и течение — разные; нет жидкости — null */
  fluidType(s: number) {
    let t = this.ft[s];
    if (t === undefined) { const f = s ? fluidOf(this.w.pal[s]) : null; t = this.ft[s] = f ? (f.src ? f.t : 'flowing_' + f.t) : null; }
    return t;
  }
  /** тик блоку через delay тиков (Level.scheduleTick); блок — имя без minecraft: */
  scheduleTick(x: number, y: number, z: number, block: string, delay: number, priority = 0) {
    return this.blockTicks.schedule({ type: block, x, y, z, t: this.time + delay, p: priority, o: this.sub++ });
  }
  scheduleFluidTick(x: number, y: number, z: number, fluid: string, delay: number, priority = 0) {
    this.ftrace?.(['fsched', x, y, z, fluid]);
    return this.fluidTicks.schedule({ type: fluid, x, y, z, t: this.time + delay, p: priority, o: this.sub++ });
  }
  hasScheduledTick(x: number, y: number, z: number, block: string) { return this.blockTicks.has(x, y, z, block); }
  willTickThisTick(x: number, y: number, z: number, block: string) { return this.blockTicks.willTickThisTick(x, y, z, block); }
  /** событие блока (Level.blockEvent): выполнится после случайных тиков этого тика */
  blockEvent(x: number, y: number, z: number, block: string, a: number, b: number) {
    const k = x + ',' + y + ',' + z + ',' + block + ',' + a + ',' + b; if (!this.events.has(k)) this.events.set(k, [x, y, z, block, a, b]);
  }
  /** случайное число 0…n−1 */
  nextInt(n: number) { let x = this.seed; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.seed = x >>> 0; return this.seed % n; }
  /** случайная клетка участка (Level.getBlockRandomPos): x, z — 0…15 от xo, zo; y — от yo по маске */
  blockRandomPos(xo: number, yo: number, zo: number, yMask: number): [number, number, number] {
    this.randValue = (Math.imul(this.randValue, 3) + 1013904223) | 0; const v = this.randValue >> 2;
    return [xo + (v & 15), yo + ((v >> 16) & yMask), zo + ((v >> 8) & 15)];
  }

  /** один тик мира — в порядке игры (ServerLevel.tick) */
  tick() {
    this.onWeather?.();
    this.time++; // tickTime
    this.blockTicks.tick(this.time, MAX_TICKS, (x, y, z, type) => this.tickBlock(x, y, z, type));
    this.onBlockTicks?.();
    this.fluidTicks.tick(this.time, MAX_TICKS, (x, y, z, type) => this.tickFluid(x, y, z, type));
    this.onFluidTicks?.();
    this.tickChunks();
    this.onChunks?.();
    this.runBlockEvents();
    this.onEntities?.();
    this.onBlockEntities?.();
  }
  /** ServerLevel.tickBlock: только если в клетке всё ещё этот блок */
  tickBlock(x: number, y: number, z: number, type: string) {
    const s = this.w.idAt(x, y, z); if (this.block(s) !== type) return; const t = this.beh(s)?.tick;
    if (t) t(this, x, y, z, s); else this.onBlockTick?.(x, y, z, type);
  }
  tickFluid(x: number, y: number, z: number, type: string) {
    this.ftrace?.(['ftick', x, y, z, type]);
    const s = this.w.idAt(x, y, z); if (this.fluidType(s) !== type) return; const t = FLUID_BEHAVIOUR.get(type)?.tick;
    if (t) t(this, x, y, z, s); else this.onFluidTick?.(x, y, z, type);
  }
  /** участки 16×16 по очереди (ServerLevel.tickChunk): снег и лёд, потом случайные тики в секциях, где есть тикающие блоки */
  private tickChunks() {
    const n = this.randomTickSpeed; if (n <= 0) return;
    for (const c of this.w.chunks.values()) for (let qz = 0; qz < 4; qz++) for (let qx = 0; qx < 4; qx++) {
      const x0 = c.x * 64 + qx * 16, z0 = c.z * 64 + qz * 16;
      if (this.onPrecipitation) for (let i = 0; i < n; i++) if (this.nextInt(48) === 0) { const p = this.blockRandomPos(x0, 0, z0, 15); this.onPrecipitation(p[0], p[2]); }
      const col = this.w.rtCols!.get(((x0 >> 4) + 65536) * 131072 + ((z0 >> 4) + 65536)); if (!col) continue;
      for (let sy = 0; sy < 128; sy++) if (col[sy]) for (let i = 0; i < n; i++) {
        const [x, y, z] = this.blockRandomPos(x0, (sy - 64) * 16, z0, 15), s = this.w.idAt(x, y, z);
        if (this.flags(s) & FLAG.randomTick) this.beh(s)?.randomTick?.(this, x, y, z, s);
        const ft = this.fluidType(s); if (ft && RANDOM_FLUID.has(ft)) FLUID_BEHAVIOUR.get(ft)?.randomTick?.(this, x, y, z, s);
      }
    }
  }
  /** события блоков (ServerLevel.runBlockEvents): по порядку; добавленные во время разбора — в этот же тик */
  private runBlockEvents() {
    for (const [k, [x, y, z, block, a, b]] of this.events) {
      this.events.delete(k);
      const s = this.w.idAt(x, y, z); if (this.block(s) === block) this.beh(s)?.triggerEvent?.(this, x, y, z, s, a, b);
    }
  }
  /** тики для сохранения с миром: [блоки, жидкости] — задержка от текущего времени */
  saveTicks(): [Saved[], Saved[]] { return [this.blockTicks.pack(this.time), this.fluidTicks.pack(this.time)]; }
  /** кусок 64×64 засыпает: забрать его тики */
  cutTicks(cx: number, cz: number): [Saved[], Saved[]] { const out: [Saved[], Saved[]] = [[], []]; for (let i = 0; i < 16; i++) { const x = cx * 64 + (i & 3) * 16, z = cz * 64 + (i >> 2) * 16; out[0].push(...this.blockTicks.cut(x, z, this.time)); out[1].push(...this.fluidTicks.cut(x, z, this.time)); } return out; }
  loadTicks([b, f]: [Saved[], Saved[]]) { this.blockTicks.unpack(b, this.time); this.fluidTicks.unpack(f, this.time); }

  // ─── большая правка ──────────────────────────────────────────────────
  /** как /fill (FillCommand): каждый блок — подогнан под соседей и поставлен без оповещений (флаг 2 и 256; strict — 816 и как есть),
   *  потом один проход: соседи каждого поставленного узнают о смене (updateNeighboursOnBlockSet). Возвращает, сколько поставлено */
  fill(cells: Iterable<[number, number, number, number]>, strict = false) {
    const done: number[] = []; let n = 0;
    for (const [x, y, z, s0] of cells) {
      const old = this.w.idAt(x, y, z);
      let s = strict ? s0 : this.updateFromNeighbourShapes(s0, x, y, z); if (this.isAir(s)) s = s0; // BlockInput.place
      if (!this.setBlock(x, y, z, s, UPDATE.CLIENTS | (strict ? UPDATE.SKIP_ALL_SIDEEFFECTS : UPDATE.SKIP_BLOCK_ENTITY_SIDEEFFECTS))) continue;
      n++; if (!strict) done.push(x, y, z, old);
    }
    for (let i = 0; i < done.length; i += 4) this.updateNeighboursOnBlockSet(done[i], done[i + 1], done[i + 2], done[i + 3]);
    return n;
  }
  /** ServerLevel.updateNeighboursOnBlockSet: после тихой установки — уход старого блока, оповещение соседей, компараторы */
  updateNeighboursOnBlockSet(x: number, y: number, z: number, old: number) {
    const s = this.w.idAt(x, y, z), nb = this.block(s);
    if (this.block(old) !== nb) this.beh(old)?.affectNeighborsAfterRemoval?.(this, x, y, z, old, false);
    this.updateNeighborsAt(x, y, z, nb);
    if (this.flags(s) & FLAG.analog) this.updateNeighbourForOutputSignal(x, y, z, nb);
  }
}
