// Движок блоков — как в игре (код 26.3: Level, SignalGetter, CollectingNeighborUpdater, LevelTicks, blockEvents): кто что узнаёт и в каком порядке, запланированные тики,
// события, блоки в пути. Что делает сам блок (провод, поршень, дверь…) — в его файле, block/ (список — block/list.ts).
// Сигнал 0…15; «сильный» (прямой) заряжает целый непрозрачный блок, и тот питает соседей. Изменился блок — соседи узнают сразу; задержки — тиками (20 в секунду).
// Сам мир не знает о редстоуне: get/put — клетки мира, full — целая ли у блока форма столкновения (isCollisionShapeFullBlock).
import { parse, str } from './blocks.ts';
import { D, DIRS, HORIZ, K, OPP, P, conductorOf, next, type Dir, type Info } from './block/block.ts';
import { blockOf } from './block/list.ts';
import { land } from './block/piston.ts';
import { liquid } from './block/simple.ts';
import { powerOf } from './block/wire.ts';

/** восемнадцать клеток через одну: соседи соседей */ const RING = [2, 0, 0, -2, 0, 0, 0, 2, 0, 0, -2, 0, 0, 0, 2, 0, 0, -2, 1, 1, 0, 1, -1, 0, -1, 1, 0, -1, -1, 0, 1, 0, 1, 1, 0, -1, -1, 0, 1, -1, 0, -1, 0, 1, 1, 0, 1, -1, 0, -1, 1, 0, -1, -1];

/** движущийся блок (PistonMovingBlockEntity): что приедет (moved), куда толкает поршень (dir — FACING поршня), выдвигается ли, это ли сама голова или основание (source) */
export type Moving = { /** каким его видит редстоун */ view: string, moved: string, dir: Dir, extending: boolean, source: boolean, progress: number, progressO: number, last: number };
/** запись стопки оповещений: одна клетка (neighborChanged), формы соседей клетки sh или 6 соседей клетки, кроме skip (updateNeighborsAt, …ExceptFromFacing) */
type Upd = ({ one: string } | { sh: string, i: number } | { x: number, y: number, z: number, skip: Dir | null, i: number }) & { src?: string };
const UPDATE_ORDER: Dir[] = ['west', 'east', 'down', 'up', 'north', 'south']; // NeighborUpdater.UPDATE_ORDER
const SHAPE_ORDER: Dir[] = ['west', 'east', 'north', 'south', 'down', 'up']; // BlockBehaviour.UPDATE_SHAPE_ORDER
type Ev = { k: string, n: string, type: number };
type Pos = [number, number, number];
type Get = (x: number, y: number, z: number) => string | undefined;

export class Redstone {
  time = 0; get: Get; full: (s: string) => boolean; private put: (x: number, y: number, z: number, s: string | null) => void;
  private infos = new Map<string, Info>(); private cond = new Map<string, boolean>();
  /** что поменялось с прошлого раза */ changed = new Set<string>();
  // запланированное (LevelTicks); thisTick — тики этого тика, которые ещё не выполнены (willTickThisTick)
  sched = new Map<string, { t: number, pr: number, seq: number, /** чей тик: блок сменился — тик пропадёт (в игре очередь — по клетке и блоку) */ n?: string }>(); /** ставит игрок, а не команда: повторитель у готового сигнала включится через тик (setPlacedBy) */ handy = true; thisTick = new Set<string>(); private seq = 0; private events: Ev[] = []; private evKeys = new Set<string>();
  /** идут тики и события блоков (ServerLevel.handlingTick) */ inTicks = false;
  // память блоков: выход компаратора (ComparatorBlockEntity), переключения факелов, провод считает свою силу и не слушает другие провода (shouldSignal), поршень втягивается
  out = new Map<string, number>(); toggles: { k: string, t: number }[] = []; wireOff = false; retracting = '';
  /** блоки в пути: мир уже показывает, куда они едут, а редстоун видит «движущийся блок» (moving_piston) */ moving = new Map<string, Moving>();

  // ─── что даёт ядро (server/core.ts) ───
  /** данные клетки (блок-сущность: предметы контейнера) — Core.bes */ data: (x: number, y: number, z: number) => unknown = () => undefined;
  /** журнал как у записи игры (тики, планирование, события блоков) — для сверки порядка */ trace?: (e: (string | number)[]) => void;
  /** форма блока со связями (стена, забор…) от соседей */ onConnect?: (k: string, s: string) => string;
  /** соседу сменили форму: ядро проверяет опору (растение, факел…); сломалось — true */ onShapeSupport?: (k: string, s: string) => boolean;
  /** шаг движущегося блока (moveCollidedEntities): ядро толкает сущности */ onPush?: (k: string, moved: string, dir: Dir, extending: boolean, source: boolean, p: number, np: number) => void;
  /** небо над датчиком: свет с учётом ночи и погоды, угол солнца */ sun?: (x: number, y: number, z: number) => [number, number] | null; /** сколько раз открыт контейнер в клетке */ readonly open = new Map<string, number>(); /** пересчитать открывших */ recount?: (x: number, y: number, z: number) => void;
  /** ночь ли для глазалии; её случайное; раскрылась или закрылась */ night?: (x: number, y: number, z: number) => boolean; bloomDice?: (x: number, y: number, z: number) => { int: (n: number) => number, double: () => number }; onBloom?: (x: number, y: number, z: number, what: 'open' | 'close', long: boolean) => void;
  /** коралл без воды: сколько ещё сверх 60 тиков (0…39) */ dries?: (x: number, y: number, z: number) => number; /** верхушка лозы срезана: возраст новой (0…24) */ sprouts?: (x: number, y: number, z: number) => number;
  /** поршень сломал блок (добыча, Block.dropResources) */ onBreak?: (x: number, y: number, z: number, s: string) => void;
  /** тик раздатчика, выбрасывателя и крафтера — предметы у Core (blockEntities.ts) */ onDispense: ((x: number, y: number, z: number, s: string) => void) | null = null;
  /** жидкость узнала о соседе */ onLiquid?: (x: number, y: number, z: number) => void;
  /** грядка или тропинка — в землю */ onTrod?: (x: number, y: number, z: number) => void;
  /** тик сыпучего блока — падающие блоки (entity/falling.ts) */ onFall: ((x: number, y: number, z: number, s: string, /** кусок сосульки: падает сразу; урон за блок высоты */ hurts?: number) => void) | null = null;
  /** нотный блок зазвенел от сигнала */ onNote: ((x: number, y: number, z: number) => void) | null = null;
  /** сердце скрипуна: сила сигнала, ночь ли */ onHeart: ((x: number, y: number, z: number) => { signal: number, awake: boolean }) | null = null;
  /** вода здесь испаряется (WATER_EVAPORATES) */ arid: ((x: number, y: number, z: number) => boolean) | null = null;
  /** свет в клетке с учётом ночи и погоды (getMaxLocalRawBrightness) */ onGlow: ((x: number, y: number, z: number) => number) | null = null; /** случайное 0…n−1 (в сверке — из записи) */ roll = (n: number) => Math.floor(Math.random() * n);
  /** икра созрела (block/frogspawn.ts), яйцо нюхача лопнуло (snifferEgg.ts), высушенный гаст ожил (driedGhast.ts) */ onSpawn: ((x: number, y: number, z: number) => void) | null = null;
  /** крик крикуна кончился (block/sculk.ts) */ onShriek?: (x: number, y: number, z: number) => void;
  /** TNT под сигналом: поджечь (ядро делает сущность и убирает блок) */ onPrime: ((x: number, y: number, z: number) => void) | null = null;
  /** капля с сосульки наполнила котёл */ onDrip?: (x: number, y: number, z: number, fluid: string) => void;
  /** подозрительный песок осыпался обратно: сторона забыта */ onSettled?: (x: number, y: number, z: number) => void;
  /** факел перегорел (levelEvent 1502) */ onBurnout?: (x: number, y: number, z: number) => void;
  /** после каждого события блока: снаружи — опора и вид от соседей (в игре — сразу в setBlock), новые события — в этом же тике */ afterEvent: (() => void) | null = null;
  /** сколько сущностей в коробке [x0, y0, z0, x1, y1, z1] (getEntitiesOfClass); living — только живые */ entityCount: ((b: number[], living: boolean) => number) | null = null;
  /** стрел в коробке */ arrows: ((b: number[]) => number) | null = null;
  /** вагонеток в коробке; fill — заполненность первой вагонетки-контейнера (null — такой нет) */ carts: ((b: number[]) => { count: number, fill: number | null }) | null = null;

  /** мирная сложность: иссушителя не собрать */ peaceful?: () => boolean; /** собрали голема: кто и где встанет; блок фигуры исчез (частицы) */ onGolem?: (type: string, x: number, y: number, z: number, rust?: number) => void; onVanish?: (x: number, y: number, z: number, s: string) => void;
  /** низ мира */ min = 0;
  constructor(get: Get, put: (x: number, y: number, z: number, s: string | null) => void, full: (s: string) => boolean) {
    this.get = (x, y, z) => { if (this.moving.size) { const m = this.moving.get(K(x, y, z)); if (m) return m.view; } return get(x, y, z); };
    this.put = put; this.full = full;
  }
  of(s: string | undefined): Info | null { if (!s) return null; let i = this.infos.get(s); if (!i) { const { name, props } = parse(s); this.infos.set(s, i = { n: name, p: props, b: blockOf(name) }); } return i; }
  /** что в клетке видит логика, пока блок едет; не едет — undefined. Мир редактора уже показывает блок на месте */
  viewAt(k: string) { return this.moving.get(k)?.view; }
  get anyMoving() { return this.moving.size > 0; }
  /** движущийся блок в клетке (для столкновений сущностей): прогресс — каким его видят сущности в этом тике */
  movingAt(k: string) { const m = this.moving.get(k); return m && { moved: m.moved, dir: m.dir, extending: m.extending, source: m.source, p: m.progressO }; }

  // ─── сигнал (SignalGetter) ───
  /** isRedstoneConductor — по состоянию один раз (горячее место проводов) */
  conductor(s: string | undefined) { if (!s) return false; let v = this.cond.get(s); if (v === undefined) this.cond.set(s, v = conductorOf(s, this.full)); return v; }
  conductorAt(x: number, y: number, z: number) { return this.conductor(this.get(x, y, z)); }
  signal(x: number, y: number, z: number, dir: Dir) { const s = this.get(x, y, z), i = this.of(s), v = i?.b.signal?.(this, i, K(x, y, z), dir) ?? 0; return this.conductor(s) ? Math.max(v, this.directTo(x, y, z)) : v; }
  private directTo(x: number, y: number, z: number) { let v = 0; for (const d of DIRS) { const [a, b, c] = D[d], i = this.of(this.get(x + a, y + b, z + c)); if (i?.b.direct) v = Math.max(v, i.b.direct(this, i, K(x + a, y + b, z + c), d)); if (v >= 15) break; } return v; }
  hasSignal(x: number, y: number, z: number, dir: Dir) { return this.signal(x, y, z, dir) > 0; }
  hasNeighborSignal(x: number, y: number, z: number) { for (const d of DIRS) { const [a, b, c] = D[d]; if (this.signal(x + a, y + b, z + c, d) > 0) return true; } return false; }
  bestNeighbor(x: number, y: number, z: number) { let v = 0; for (const d of DIRS) { const [a, b, c] = D[d], s = this.signal(x + a, y + b, z + c, d); if (s >= 15) return 15; if (s > v) v = s; } return v; }
  /** getControlInputSignal: боковой вход; only — только от повторителей и компараторов */
  control(x: number, y: number, z: number, dir: Dir, only: boolean) {
    const s = this.get(x, y, z), i = this.of(s); if (!i) return 0; if (!only && i.n === 'redstone_block') return 15; if (!only && i.n === 'redstone_wire') return powerOf(this, s);
    return (only ? i.b.diode : i.b.side) ? i.b.direct?.(this, i, K(x, y, z), dir) ?? 0 : 0;
  }
  /** getAnalogOutputSignal: число для компаратора, который смотрит в сторону f; null — блок числа не даёт */
  analog(x: number, y: number, z: number, f?: Dir): number | null { const s = this.get(x, y, z), i = this.of(s); return i?.b.analog?.(this, x, y, z, i, s!, f) ?? null; }

  // ─── мир: сменить блок ───
  /** только клетка: никто не узнаёт */
  write(k: string, s: string | null) { const [x, y, z] = P(k); this.put(x, y, z, s); this.changed.add(k); }
  /** Level.setBlock флагом 2: соседи не узнают, формы — да (вид и наблюдатели) */
  setQuiet(k: string, s: string | null) { this.write(k, s); this.shape(k); }
  setQuietAt(x: number, y: number, z: number, s: string) { if (this.get(x, y, z) !== s) this.setQuiet(K(x, y, z), s); }
  /** setBlockAndUpdate (флаг 3): то же — ничего; иначе соседи и формы */
  setBlockAndUpdate(x: number, y: number, z: number, s: string | null) {
    const was = this.get(x, y, z) ?? null; if (was === s) return; const k = K(x, y, z); this.src = this.of(was ?? undefined)?.n ?? '';
    this.write(k, s); this.multi(x, y, z); if (s) this.forOutput(x, y, z, s); this.shape(k);
  }
  /** блок сменил состояние сам (сигнал, тик) — соседи узнают так, как в игре у этого блока (notify) */
  setState(x: number, y: number, z: number, i: Info, props: Record<string, string>) {
    this.src = i.n; const s = str(i.n, { ...i.p, ...props }), k = K(x, y, z); this.write(k, s);
    if (i.b.notify) { if (i.b.notify(this, x, y, z, i, k)) return; } else { this.multi(x, y, z); this.forOutput(x, y, z, s); }
    this.shape(k);
  }

  // ─── оповещения ───
  // стопка, как CollectingNeighborUpdater: что добавилось во время шага, выполняется раньше следующего шага (вглубь); «оповестить 6 соседей» —
  // по одному за шаг, в порядке UPDATE_ORDER. Формы — через ту же стопку (1.21.2+): блок с флагом 3 сначала ставит оповещение соседей,
  // потом формы — и всё, что вызвали оповещения, идёт раньше форм (рельсы с питанием). Оповещения выполняются сразу
  private stk: Upd[] = []; private added: Upd[] = []; private running = false; private chained = 0;
  /** блок, от имени которого идут оповещения (block в neighborChanged) — запоминается в записи стопки; нужен развилке рельсов */ src = '';
  /** опору соседей проверяем сразу только там, где это сверено с игрой (голова поршня встала или ушла); остальное — после тика (loose) */ private support = false;
  /** level.neighborChanged(pos): одна клетка узнаёт о смене */
  queueAt(k: string) { this.addAndRun({ one: k }); }
  /** updateNeighborsAt: шесть соседей узнают о смене */
  multi(x: number, y: number, z: number, skip: Dir | null = null) { this.addAndRun({ x, y, z, skip, i: UPDATE_ORDER[0] === skip ? 1 : 0 }); }
  updateAt(k: string) { const [x, y, z] = P(k); this.multi(x, y, z); }
  neighborsAt(x: number, y: number, z: number) { this.src = this.of(this.get(x, y, z))?.n ?? ''; this.multi(x, y, z); }
  /** updateNeighborsInFront (повторитель, компаратор, наблюдатель): клетка спереди, потом её соседи, кроме него самого */
  front(x: number, y: number, z: number, facing: Dir) { const c = next(x, y, z, OPP[facing]); this.queueAt(K(...c)); this.multi(...c, facing); }
  /** соседи и соседи соседей */
  bump(x: number, y: number, z: number) { this.multi(x, y, z); for (const d of DIRS) this.multi(...next(x, y, z, d)); }
  /** соседи клетки узнают, что её вид сменился (updateShape) */
  shape(k: string) { this.addAndRun({ sh: k, i: 0 }); }
  shapeSupport(k: string) { this.support = true; try { this.shape(k); } finally { this.support = false; } }
  /** одна клетка узнаёт, что сменился сосед со стороны d */
  shapeOne(k: string, d: Dir) { const [x, y, z] = P(k); this.reshape(x, y, z, d); }
  private reshape(x: number, y: number, z: number, d: Dir) {
    const s = this.get(x, y, z), i = this.of(s); if (!i) return; const k = K(x, y, z);
    if (this.support && this.onShapeSupport?.(k, s!)) { this.changed.add(k); this.updateAt(k); return; } // не держится: Block.updateOrDestroy — ломается сразу, с добычей
    i.b.shaped?.(this, x, y, z, i, k, d, s!);
  }
  private addAndRun(u: Upd) {
    if (this.chained++ >= 1000000) return; // MAX_CHAINED_NEIGHBOR_UPDATES
    u.src = this.src; if (this.running) { this.added.push(u); return; } this.stk.push(u); this.running = true;
    try {
      while (this.stk.length || this.added.length) {
        for (let i = this.added.length - 1; i >= 0; i--) this.stk.push(this.added[i]); this.added.length = 0;
        const top = this.stk[this.stk.length - 1]; while (!this.added.length) if (!this.step(top)) { this.stk.pop(); break; }
      }
    } finally { this.stk.length = 0; this.added.length = 0; this.running = false; this.chained = 0; }
  }
  /** шаг записи: true — в записи ещё есть шаги */
  private step(u: Upd): boolean {
    this.src = u.src!; if ('one' in u) { this.neighborChanged(u.one); return false; }
    if ('sh' in u) { const [x, y, z] = P(u.sh), e = SHAPE_ORDER[u.i++]; this.reshape(...next(x, y, z, e), OPP[e]); return u.i < 6; }
    const d = UPDATE_ORDER[u.i++]; this.tell(u.x + D[d][0], u.y + D[d][1], u.z + D[d][2]); if (u.i < 6 && UPDATE_ORDER[u.i] === u.skip) u.i++; return u.i < 6;
  }
  neighborChanged(k: string) { const [x, y, z] = P(k); this.tell(x, y, z); }
  private tell(x: number, y: number, z: number) { const i = this.of(this.get(x, y, z)); if (i?.b.changed) i.b.changed(this, x, y, z, i, K(x, y, z)); } // соседу без реакции — пустой вызов (ключ не строим)
  /** updateNeighbourForOutputSignal: у блока со «счётом» сменилось состояние — компараторы рядом по горизонтали и за проводящим блоком */
  forOutput(x: number, y: number, z: number, s: string | null | undefined) {
    if (!this.of(s ?? undefined)?.b.analog) return; const cmp = (c: Pos) => this.of(this.get(...c))?.n === 'comparator';
    for (const d of HORIZ) { const c = next(x, y, z, d), far = next(x, y, z, d, 2); if (cmp(c)) this.queueAt(K(...c)); else if (this.conductorAt(...c) && cmp(far)) this.queueAt(K(...far)); }
  }
  /** у контейнера сменились предметы (BlockEntity.setChanged) — компараторы рядом узнают */
  dataChanged(x: number, y: number, z: number) { this.forOutput(x, y, z, this.get(x, y, z)); }

  // ─── сущности ───
  /** сущность коснулась блока (entityInside): плита, нить, рельс, кнопка; standing — стоит сверху */
  entityInside(x: number, y: number, z: number, standing = false) { const i = this.of(this.get(x, y, z)); if (i) i.b.inside?.(this, x, y, z, i, K(x, y, z), standing); }
  /** Projectile.onHitBlock: face — 0…5 (−x +x −y +y −z +z), pt — точка попадания */
  projectileHit(x: number, y: number, z: number, face: number, pt: number[], arrow = false) { const i = this.of(this.get(x, y, z)); if (i) i.b.hit?.(this, x, y, z, i, K(x, y, z), face, pt, arrow); }

  // ─── правка мира снаружи (игрок, вода, рост) ───
  /** блок в клетке убрали или поставили: он сам говорит, кому, кроме 6 соседей, об этом знать (affectNeighborsAfterRemoval, onPlace). Поэтому поршень, запитанный
   *  через блок сверху (квази-связь), узнаёт о сигнале не всегда — как в игре */
  emit(x: number, y: number, z: number, s: string | null | undefined, placed: boolean, pre?: Map<string, string | null>) {
    const i = this.of(s ?? undefined); this.src = i?.n ?? ''; if (i) (placed ? i.b.placed : i.b.removed)?.(this, x, y, z, i, K(x, y, z), s!, pre);
  }
  /** клетки сменились; old — что было (правка): соседи узнают по правилу и старого, и нового блока. Без old (вода, рост) — с запасом: соседи соседей */
  touch(keys: Iterable<string>, old?: Map<string, string | null>) {
    for (const k of keys) {
      const [x, y, z] = P(k), i = this.of(this.get(x, y, z)), was = old?.get(k), wi = was ? this.of(was) : null, same = i && wi?.n === i.n; i?.b.arrive?.(this, x, y, z, i, k);
      if (same && i.b.switched) { i.b.switched(this, x, y, z, i, k); continue; } if (i?.b.diode) this.out.delete(k);
      if (!old) { this.rouse(x, y, z, k); continue; }
      const fresh = !!i && !same; this.src = ''; if (!fresh || !i.b.numb) this.queueAt(k); // сама клетка (поставленный провод считает силу, лампа — сигнал…)
      const now = this.get(x, y, z) || null; this.src = wi?.n ?? '';
      if ((wi?.n || '') !== (i?.n || '')) { if (was) this.emit(x, y, z, was, false, old); if (now) this.emit(x, y, z, now, true, old); }
      else if (i && was !== now && i.b.clicked?.(this, x, y, z, i, k)) { this.shape(k); continue; } // тот же блок, другое состояние — нажали (рычаг, кнопка, повторитель…)
      if ((this.get(x, y, z) || null) !== now) continue; // Level.setBlock: onPlace сам поменял клетку (крюк записал нить) — соседи и формы от этой правки уже не оповещаются
      this.src = wi?.n ?? ''; this.multi(x, y, z); this.forOutput(x, y, z, now); // флаг 1: 6 соседей, потом компараторы (у блоков со «счётом»)
      this.shape(k); if (fresh && this.handy && this.get(x, y, z)) { const q = this.of(this.get(x, y, z)); q?.b.seated?.(this, x, y, z, q, k); }
      if (old?.size === 1 && same) i.b.relinked?.(this, x, y, z, i, wi!);
    }
  }

  /** чем занят блок с точки зрения оповещений, по номеру состояния (даёт ядро; нет — обходим всех): 1 — узнаёт о смене соседа, 2 — жидкость (узнаёт, если задано onLiquid), 4 — смотрит на вид соседа */ earsAt?: (x: number, y: number, z: number) => number;
  /** то же по самому состоянию */ ears(s: string | undefined) { const b = this.of(s)?.b; return !b ? 0 : (b === liquid ? 2 : b.changed ? 1 : 0) | (b.shaped ? 4 : 0); }
  /** touch() без old: оповестить клетку, её соседей и соседей соседей. Почти всегда вокруг камень, земля и вода, которым всё равно, а обход — 49 шагов стопки на клетку: у новой земли, где потекла вода, это было до 9 мс за тик (замер 2026-12-30).
   *  Сперва смотрим, есть ли кому слушать; нет — обход ничего бы не сделал */
  private rouse(x: number, y: number, z: number, k: string) {
    const e = this.moving.size || this.trace || this.running ? undefined : this.earsAt; let near = 7, far = 7; if (e) { near = far = 0; const m = this.onLiquid ? 3 : 1; for (const d of DIRS) { const [a, b, c] = D[d]; near |= e(x + a, y + b, z + c); } far = near | e(x, y, z);
      for (let i = 0; !(far & m) && i < RING.length; i += 3) far |= e(x + RING[i], y + RING[i + 1], z + RING[i + 2]); far &= m; }
    this.src = ''; if (far) { this.queueAt(k); this.bump(x, y, z); this.shape(k); } else if (near & 4) this.shape(k);
  }

  // ─── тики и события ───
  schedule(k: string, delay: number, pr = 0) {
    if (this.trace) this.trace(['sched', ...P(k), this.of(this.get(...P(k) as Pos))?.n ?? '']); // журнал — как LevelTicks.schedule: и повторные
    if (!this.waits(k)) this.sched.set(k, { t: this.time + delay, pr, seq: this.seq++, n: this.nameAt(k) });
  }
  private nameAt(k: string) { return this.of(this.get(...P(k) as Pos))?.n; }
  /** у блока в клетке уже есть свой тик (hasScheduledTick) */
  waits(k: string, n = this.nameAt(k)) { const v = this.sched.get(k); return !!v && (v.n === undefined || v.n === n); }
  scheduleAt(x: number, y: number, z: number, delay: number) { this.schedule(K(x, y, z), delay); }
  /** Level.blockEvent */
  event(k: string, n: string, type: number) { if (this.trace) this.trace(['queue', ...P(k), n, type]); const id = k + '|' + type; if (this.evKeys.has(id)) return; this.evKeys.add(id); this.events.push({ k, n, type }); }
  tickAt(k: string) { const [x, y, z] = P(k), i = this.of(this.get(x, y, z)); if (!i) return; this.src = i.n; if (this.trace) this.trace(['tick', x, y, z, i.n]); i.b.tick?.(this, x, y, z, i, k); }
  /** есть ли запланированное (тики нужны, только пока что-то ждёт) */
  get busy() { return this.sched.size > 0 || this.events.length > 0 || this.moving.size > 0; }
  /** время идёт и без дел (как время мира): окно выгорания факела (60 тиков) считается от настоящего времени */
  skip(n = 1) { this.time += n; }
  /** тик игры: запланированное на этот тик — по приоритету, потом по порядку постановки */
  tick() {
    this.time++; const due = [...this.sched].filter(([, v]) => v.t <= this.time).sort((a, b) => a[1].t - b[1].t || a[1].pr - b[1].pr || a[1].seq - b[1].seq); this.inTicks = true;
    // как LevelTicks: все тики этого тика снимаются из очереди до выполнения — блок, чей тик уже собран, может получить новый
    // (наблюдатель увидел смену перед своим тиком — ещё тик через 2 и раньше своего «погаснуть»; сверено журналом игры, door3-user)
    for (const [k] of due) { this.sched.delete(k); this.thisTick.add(k); }
    // повторитель, компаратор и факел, чей тик уже собран (willTickThisTick), второй не ставят (наблюдатель и лампа — ставят: они смотрят только очередь, hasScheduledTick). Дверь на летающих машинах
    for (const [k, v] of due) { this.thisTick.delete(k); if (v.n === undefined || v.n === this.nameAt(k)) this.tickAt(k); }
    // события блоков (поршни) — после запланированных тиков; новые события — в том же тике
    for (let n = 0; this.events.length && n < 10000; n++) {
      const e = this.events.shift()!; this.evKeys.delete(e.k + '|' + e.type); const i = this.of(this.get(...P(e.k) as Pos)); if (this.trace) this.trace(['event', ...P(e.k), e.n, e.type]);
      if (i?.n === e.n) i.b.event?.(this, e.k, i, e.type); this.afterEvent?.();
    }
    this.inTicks = false; // тики и события блоков (runBlockEvents) — внутри, блок-сущности — уже нет
    // движущиеся блоки (PistonMovingBlockEntity.tick): +0,5 за тик; доехал — на следующем тике встаёт на место
    for (const [k, m] of [...this.moving]) {
      if (this.moving.get(k) !== m) continue; m.last = this.time; m.progressO = m.progress; if (m.progressO >= 1) { land(this, k, m, false); continue; }
      this.onPush?.(k, m.moved, m.dir, m.extending, m.source, m.progress, m.progress + .5); m.progress = Math.min(1, m.progress + .5);
    }
  }
  take() { const c = [...this.changed]; this.changed.clear(); return c; }
  /** запланированное — в сохранение (LevelChunkTicks.pack: через сколько тиков, важность, по порядку) и всё, что ещё идёт: блоки в пути, события поршней, выходы компараторов, перегорающие факелы */
  save() {
    return { sched: [...this.sched].sort((a, b) => a[1].seq - b[1].seq).map(([k, v]) => [k, v.t - this.time, v.pr, v.n] as [string, number, number, string?]), toggles: this.toggles.map(t => [t.k, t.t - this.time] as [string, number]),
      out: [...this.out], moving: [...this.moving].map(([k, m]) => [k, { ...m, last: m.last - this.time }] as [string, Moving]), events: this.events.map(e => ({ ...e })) };
  }
  /** кусок засыпает: всё его запланированное — отдать и забыть */
  cut(mine: (k: string) => boolean): ReturnType<Redstone['save']> {
    const s = this.save(), pick = { sched: s.sched.filter(v => mine(v[0])), toggles: s.toggles.filter(v => mine(v[0])), out: s.out.filter(v => mine(v[0])), moving: s.moving.filter(v => mine(v[0])), events: s.events.filter(e => mine(e.k)) };
    for (const [k] of pick.sched) this.sched.delete(k); this.toggles = this.toggles.filter(t => !mine(t.k)); for (const [k] of pick.out) this.out.delete(k); for (const [k] of pick.moving) this.moving.delete(k);
    if (pick.events.length) { this.events = this.events.filter(e => !mine(e.k)); for (const e of pick.events) this.evKeys.delete(e.k + '|' + e.type); } return pick;
  }
  restore(s: ReturnType<Redstone['save']>) {
    for (const [k, d, pr, n] of s.sched) this.sched.set(k, { t: this.time + d, pr, seq: this.seq++, n });
    for (const [k, d] of s.toggles) this.toggles.push({ k, t: this.time + d }); for (const [k, v] of s.out) this.out.set(k, v); for (const [k, m] of s.moving) this.moving.set(k, { ...m, last: this.time + m.last });
    for (const e of s.events) { this.events.push(e); this.evKeys.add(e.k + '|' + e.type); }
  }
  clear() { this.sched.clear(); this.thisTick.clear(); this.out.clear(); this.toggles.length = 0; this.moving.clear(); this.events.length = 0; this.evKeys.clear(); }
}
