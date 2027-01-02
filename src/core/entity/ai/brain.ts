// Ум моба (5е): цели по важности (GoalSelector: проверяются через тик), куда идти (LandRandomPos, DefaultRandomPos), путь (GroundPathNavigation),
// руль (MoveControl, LookControl, JumpControl) и поворот тела за головой (BodyRotationControl). Какие у моба цели — в его файле (animal/, monster/),
// сами цели — в goal/. Порядок обращений к случайному — как в игре: сцены mob-* сходятся с записью тик в тик.
// Ум не сохраняется — после загрузки начинает заново (как в игре).
import type { Mind } from './mind.ts';
import { info, FLAG } from '../../world/game.ts';
import { fluidOf } from '../../world/fluid.ts';
import { GameRandom } from '../../random.ts';
import { MOVING, box, dims, f32, nm, type Ent } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { DEG, atan2, clamp, limit, towards, wrap, yawTo } from './angles.ts';
import { findPath, floorLevel, malusOf, pathType, PT, type Path, type Memo, type Walker } from './path.ts';
import type { AiEnv, Kind, Mob } from '../mob.ts';

/** чем занята цель: две цели с общим флагом сразу не работают */
export const MOVE = 1, LOOK = 2, JUMP = 4, TARGET = 8;
/** цель (Goal): можно ли начать, продолжать ли; every — тикать каждый тик, а не через один */
export type Goal = { prio: number, flags: number, /** номера флагов (замков) */ keys: number[], on: boolean, every?: boolean, /** более важная цель её не перебьёт (isInterruptable) */ firm?: boolean, can: () => boolean, go: () => boolean, start?: () => void, stop?: () => void, tick?: () => void };
export type GoalDef = Omit<Goal, 'prio' | 'flags' | 'keys' | 'on'>;
const keysOf = (flags: number) => [0, 1, 2, 3].filter(i => flags & 1 << i);
/** приманка на удочке, которой правят в седле */
export const STICKS: Record<string, string> = { strider: 'warped_fungus_on_a_stick', pig: 'carrot_on_a_stick' };
/** Mob.DEFAULT_ATTACK_REACH: насколько дальше своей коробки достаёт */
const REACH = Math.sqrt(f32(2.04)) - f32(.6);
export const dist2 = (o: { x: number, y: number, z: number }, x: number, y: number, z: number) => (o.x - x) ** 2 + (o.y - y) ** 2 + (o.z - z) ** 2;
/** клетка, где ноги */
export const foot = (o: Ent) => [Math.floor(o.x), Math.floor(o.y), Math.floor(o.z)];
/** своё состояние вида (злость, мокрый ли…): живёт вместе с умом, видно только файлу вида */
export function state<T>(make: () => T) { const all = new WeakMap<Brain, T>(); return (b: Brain) => { let s = all.get(b); if (!s) all.set(b, s = make()); return s; }; }

export class Brain {
  e: Mob; env: AiEnv; m: Kind; rnd: GameRandom; /** ум с памятью, если есть (mindOf) */ mind: Mind | null = null;
  /** цели и выбор цели (targetSelector — раньше остальных) */
  private goals: Goal[] = []; private hunts: Goal[] = []; private lock: (Goal | null)[] = [null, null, null, null];

  // ввод для ходьбы (xxa — вбок, zza — вперёд), прыжок
  xxa = 0; zza = 0; /** вверх-вниз; не падает (setNoGravity) — летучие */ yya = 0; light = false; /** ничто не тормозит (setDiscardFriction) */ slick = false; speed = 0; jumping = false; jump = false; noJump = 0;
  /** скорость в воздухе (getFlyingSpeed: под всадником — своя) */ air = f32(.02);
  /** сколько тиков игрок далеко (дальше 100 — не гуляет); первый тик; был в воде */
  noAction = 0; first = true; wet = false;
  /** когда напугали (тик мира), убегает ли сейчас */
  scared = -1e9; panicking = false;
  /** кто ранил последним (lastHurtByMob) и на каком своём тике */
  hurtBy: { id: number, at: number } | null = null;
  /** руки подняты (isAggressive), сколько раз ударил; упёрся в стену — лезет */
  angry = false; /** празднует победу в набеге */ glad = false; swings = 0; climbing = false;
  /** прибавка к скорости, бежит ли (setSprinting: × 1.3 и прыжок дальше), штрафы клеток пути вместо обычных, прячется ли от солнца */
  bonus = 0; sprint = false; malus: Record<number, number> | undefined; shade = false;

  // PathNavigation
  /** ищет путь к самой цели, даже если она в блоке (setCanPathToTargetsBelowSurface) */ deep = false;
  /** верхом на мобе: ноги — его ум (getControlledVehicle); сам под седоком-мобом — свои цели хода, прыжка и взгляда молчат */ steed: Brain | null = null; driven = false;
  /** сидит в вагонетке */ cart: Ent | null = null;
  private way: Path | null = null; get path(): Path | null { return this.steed ? this.steed.path : this.way; } set path(v: Path | null) { if (this.steed) this.steed.path = v; else this.way = v; }
  /** speedModifier: пока никуда не шёл — 0 */ sm = 0; target: number[] | null = null; reach = 1; navT = 0; stuckT = 0; stuckPos = [0, 0, 0]; node = '0,0,0'; timer = 0; lastCheck = 0; timeLimit = 0; later = false; lastPath = 0; climbTo: number[] | null = null; /** застрял (isStuck); закрытая деревянная дверь — не помеха пути (canOpenDoors) */ stuck = false; doors = false;
  // MoveControl, LookControl, BodyRotationControl
  /** на поводке: от кого и насколько отходит (setHomeTo); какие цели сейчас нельзя (disableControlFlag) */ post: { c: number[], r: number } | null = null; off = 0;
  op: 'wait' | 'move' | 'jump' | 'strafe' = 'wait'; want = [0, 0, 0]; wantSpeed = 0; side = [0, 0]; look = [0, 0, 0]; lookT = 0; lookSpeed = 0; lookPitch = 40; stable = 0; stableHead = 0;
  private aim: number | null = null; private seen = new Map<number, boolean>();

  constructor(e: Mob, env: AiEnv, m: Kind, seed: number) {
    this.e = e; this.env = env; this.m = m; this.malus = m.malus; this.doors = !!(m.doors || e.rams); this.rnd = new GameRandom(BigInt(Math.floor(seed)));
    m.goals(this);
  }
  goal(prio: number, flags: number, g: GoalDef) { this.goals.push({ prio, flags, keys: keysOf(flags), on: false, ...g }); }
  /** removeAllGoals: всё бросил и больше ничего не хочет */
  wipe() { for (const g of this.goals) this.halt(g); this.goals = []; }
  hunt(prio: number, g: GoalDef, flags = TARGET) { this.hunts.push({ prio, flags, keys: keysOf(flags), on: false, ...g }); }

  // ─── что вокруг ───
  get eye() { return this.env.eyeOf(this.e); }
  /** насколько далеко видит цель (FOLLOW_RANGE) */
  get range() { return (this.m.range ?? 16) * (this.e.keen ?? 1); }
  /** правит всадник (hasControllingPassenger) — сам не гуляет */
  get led() { const { e } = this, s = STICKS[e.type]; return !!e.rider && !!e.saddle && (!s || this.env.hold().includes(s)); }
  far(o: Ent) { return dist2(o, this.e.x, this.e.y, this.e.z); }
  eyesOf(t: Ent) { return t.y + (t.kind === 'mob' ? this.env.eyeOf(t as Mob) : t.kind === 'item' ? f32(.2125) : this.env.eye()); }
  /** Sensing.hasLineOfSight: раз за тик */
  see(t: Ent) {
    let v = this.seen.get(t.id); if (v !== undefined) return v; const e = this.e;
    v = dist2(t, e.x, e.y, e.z) <= 16384 && !this.env.blocked([e.x, e.y + this.eye, e.z], [t.x, this.eyesOf(t), t.z]); this.seen.set(t.id, v); return v;
  }
  /** isWithinMeleeAttackRange */
  near(t: Ent) { const a = box(this.e), b = box(t), v = this.steed ? box(this.steed.e) : this.cart && box(this.cart); if (v) for (const i of [0, 2]) { a[i] = Math.min(a[i], v[i]); a[i + 3] = Math.max(a[i + 3], v[i + 3]); } /* верхом — и коробка того, на ком сидит */ const r = REACH + (this.m.reach ?? 0); return a[0] - r < b[3] && a[3] + r > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] - r < b[5] && a[5] + r > b[2]; }
  /** цель: номер моба, −1 — игрок (setTarget) */
  get foe() { return this.aim; }
  set foe(v: number | null) { const was = this.aim; this.aim = v; this.m.target?.(this, v, was); }
  /** getTarget: цель, если жива и трогать можно (хозяина — нельзя) */
  enemy(id = this.foe): Ent | null { return id === null ? null : id < 0 ? this.env.safe() || this.e.tame || this.m.spares?.(this.e, id, null) ? null : this.env.player() : this.other(id); }
  private other(id: number) { const o = this.env.find(id); return o && (o.limp || this.m.spares?.(this.e, id, o)) ? null : o; }
  cell() { return foot(this.e); }
  block(dy: number) { const [x, y, z] = this.cell(); return this.env.get(x, y + dy, z); }
  /** память о клетках, пока моб перебирает места за один ход (path.ts, Memo) */ memo: Memo | undefined;
  walker(): Walker { return { memo: this.memo, get: this.env.get, minY: this.env.minY, e: this.e, inFluid: this.e.water > 0 || this.e.lava > 0, float: this.m.swims, malus: this.malus, range: Math.max(this.range, this.m.trek ?? 0) * 16, drop: this.maxDrop(), doors: this.doors, nav: this.m.nav, breach: this.m.breach, frogs: this.m.frogs, wades: this.m.wades, flat: this.m.flat, fences: this.m.fences, tied: this.e.heart, rnd: this.rnd }; }
  /** getMaxFallDistance: за целью спрыгнет и выше 3 блоков — сколько здоровья не жалко */
  private maxDrop() {
    const e = this.e, hp = this.m.maxHp?.(e) ?? this.m.hp; if (!this.enemy()) return 3; const brave = this.m.brave?.(e); if (brave !== undefined) return 3 + brave;
    return 3 + Math.max(0, Math.trunc(f32(e.hp - f32(hp * f32(.33)))) - (3 - this.env.diff()) * 4);
  }
  private get gait() { const fx = this.e.fx, v = ((this.e.speed ?? this.m.speed) * (this.e.age < 0 ? this.m.ageless === true ? 1.5 : this.m.hasty ?? 1 : 1) + this.bonus - (this.e.chill ?? 0)) * (fx?.has('slowness') ? Math.max(0, 1 - f32(.15) * fx.level('slowness')) : 1) * (fx?.has('speed') ? 1 + f32(.2) * fx.level('speed') : 1); return this.sprint ? v * (1 + f32(.3)) : v; }
  /** Mob.lookAt: повернуться сразу, но не больше чем на max */
  face(t: Ent, max: number) {
    const e = this.e, x = t.x - e.x, z = t.z - e.z;
    e.pitch = towards(e.pitch, f32(-f32(atan2(this.eyesOf(t) - (e.y + this.eye), Math.sqrt(x * x + z * z)) * DEG)), max); e.rot = towards(e.rot, yawTo(x, z), max);
  }
  /** смотреть в глаза */
  watch(t: Ent, speed?: number, pitch?: number) { this.lookAt(t.x, this.eyesOf(t), t.z, speed, pitch); }

  // ─── цели (GoalSelector) ───
  private halt(g: Goal) { if (g.on) { g.on = false; g.stop?.(); } }
  private run(all: boolean, list = this.goals) { for (const g of list) if (g.on && (all || g.every)) g.tick?.(); }
  /** нет ли среди замков цели важнее */
  private open(g: Goal) { for (const i of g.keys) { const l = this.lock[i]; if (l && (l.firm || g.prio >= l.prio)) return false; } return true; }
  private select(list = this.goals) {
    for (const g of list) if (g.on && (this.off & g.flags || !g.go())) this.halt(g);
    for (let i = 0; i < 4; i++) if (this.lock[i] && !this.lock[i]!.on) this.lock[i] = null;
    for (const g of list) { if (g.on || this.off & g.flags) continue;
      if (!this.open(g) || !g.can()) continue;
      for (const i of g.keys) { if (this.lock[i]) this.halt(this.lock[i]!); this.lock[i] = g; } if (!g.on) { g.on = true; g.start?.(); } }
    this.run(true, list);
  }
  /** Mob.serverAiStep */
  step() {
    const e = this.e; if (this.m.monster && this.magic() > .5) this.noAction += 2; this.noAction++; this.seen.clear();
    if ((e.tickCount + e.id) % 2 !== 0 && e.tickCount > 1) this.run(false); else { this.select(this.hunts); this.select(); }
    const up = this.steed; this.steed = null; this.navigate(); this.m.think?.(this); if (this.m.steer) this.m.steer(this); else this.steer(); this.steed = up; this.turnHead(); if (this.m.springs) this.m.springs(this); else { this.jumping = this.jump; this.jump = false; }
  }

  /** как далеко от дома уходит (homeRadius); null — дома нет */
  private yard() { if (this.post) return this.post; const a = this.m.area, c = a && this.e.mem?.home; return c ? { c, r: typeof a === 'number' ? a : a!(this.e) } : null; }
  /** isWithinHome: дом недалеко (у кого он есть) */
  atHome(p: number[]) { const h = this.yard(); return !h || (p[0] - h.c[0]) ** 2 + (p[1] - h.c[1]) ** 2 + (p[2] - h.c[2]) ** 2 < h.r ** 2; }
  /** то же для точки, а не клетки */
  inYard(p: number[]) { return this.atHome(p.map(v => v - .5)); }
  /** generateRandomPosTowardDirection: у кого есть дом — ближе к нему; far — так далеко от дома, что уже всё равно (mobRestricted) */
  homing(x: number, z: number, h: number) { const c = this.yard()?.c, { e, rnd: r } = this; if (!c || h <= 1) return [x, z]; x += (e.x > c[0] ? -1 : 1) * (r.double() * h / 2); z += (e.z > c[2] ? -1 : 1) * (r.double() * h / 2); return [x, z]; }
  strays(h: number) { const q = this.yard(); return !q || !(dist2(this.e, q.c[0] + .5, q.c[1] + .5, q.c[2] + .5) < (q.r + h + 1) ** 2); }

  // ─── куда пойти (RandomPos): 10 попыток, лучшая по весу клетки (животные любят траву) ───
  pick(h: number, v: number, land: boolean, weigh = (c: number[]) => this.value(c[0], c[1], c[2])) {
    const { e, env, rnd: r } = this, { get, minY } = env, w = this.walker(), stray = this.strays(h); let best = -Infinity, pos: number[] | null = null;
    for (let i = 0; i < 10; i++) {
      const dx = r.int(2 * h + 1) - h, dy = r.int(2 * v + 1) - v, dz = r.int(2 * h + 1) - h, [X, Z] = this.homing(dx, dz, h), x = Math.floor(X + e.x), z = Math.floor(Z + e.z); let y = Math.floor(dy + e.y);
      if (y < minY || !stray && !this.atHome([x, y, z]) || !this.solidUnder(x, y, z)) continue;
      if (land) { while (y <= 1023 && this.solid(x, y, z)) y++; if (fluidOf(get(x, y, z) ?? undefined)?.t === 'water') continue; } // movePosUpOutOfSolid
      if (malusOf(w, pathType(get, minY, x, y, z)) !== 0) continue;
      const q = weigh([x, y, z]); if (q > best) { best = q; pos = [x, y, z]; }
    }
    return pos;
  }
  /** DefaultRandomPos.getPosAway: наугад в сторону от p (до 90° в обе стороны) */
  away(p: Ent, h: number, v: number) { return this.toward(this.e.x - p.x, this.e.z - p.z, h, v); }
  /** RandomPos.generateRandomDirectionWithinRadians: наугад в сторону (dx, dz); land — не в воду, из блока — наверх (LandRandomPos) */
  toward(dx: number, dz: number, h: number, v: number, land = false, wide = f32(Math.PI / 2)) {
    const e = this.e, r = this.rnd, { get, minY } = this.env, w = this.walker(), mid = atan2(dz, dx) - f32(Math.PI / 2), stray = this.strays(h); let best = -Infinity, pos: number[] | null = null;
    for (let i = 0; i < 10; i++) { const a = mid + f32(f32(2 * r.float()) - 1) * wide, d = Math.sqrt(r.double()) * h * f32(Math.sqrt(2)), X = -d * Math.sin(a), Z = d * Math.cos(a); if (Math.abs(X) > h || Math.abs(Z) > h) continue;
      const Y = r.int(2 * v + 1) - v, [x1, z1] = this.homing(Math.floor(X), Math.floor(Z), h), x = Math.floor(x1 + e.x), z = Math.floor(z1 + e.z); let y = Math.floor(Y + e.y); if (y < minY || !stray && !this.atHome([x, y, z]) || !this.solidUnder(x, y, z)) continue;
      if (land) { while (y <= 1023 && this.solid(x, y, z)) y++; if (fluidOf(get(x, y, z) ?? undefined)?.t === 'water') continue; }
      if (malusOf(w, pathType(get, minY, x, y, z)) !== 0) continue;
      const q = this.value(x, y, z); if (q > best) { best = q; pos = [x, y, z]; } }
    return pos;
  }
  land(h: number, v: number) { return this.pick(h, v, true); }
  anywhere(h: number, v: number) { return this.pick(h, v, false); }
  solid(x: number, y: number, z: number) { if (y < this.env.minY) return MOVING.floor; const s = this.env.get(x, y, z); return !!s && !!((info(s)?.flags ?? 0) & FLAG.solid); }
  /** isStableDestination: под клеткой — сплошной блок (isSolidRender: непрозрачный и целый) */
  solidUnder(x: number, y: number, z: number) {
    const own = this.m.lands?.(this, x, y, z); if (own !== undefined) return own;
    if (this.m.nav) { const s = y < this.env.minY ? null : this.env.get(x, y, z), i = s ? info(s) : null; return this.m.nav === 'swim' ? !(i && i.flags & FLAG.occlude && i.flags & FLAG.collisionFull) : y < this.env.minY || !!i && i.collision.some(b => b[0] <= -.5 && b[2] <= -.5 && b[3] >= .5 && b[5] >= .5 && b[4] >= .5); } // рыбам — не глухой блок, птицам — на который можно сесть
    if (y - 1 < this.env.minY) return MOVING.floor; const s = this.env.get(x, y - 1, z), i = s ? info(s) : null; if (!i || !(i.flags & FLAG.occlude)) return false; const o = i.occlusion; return o.length === 1 && o[0].every((v, j) => v === (j < 3 ? -.5 : .5)); }
  /** getWalkTargetValue: животные — дёрн 10, иначе по свету; монстры — чем темнее, тем лучше */
  shine(x: number, y: number, z: number) { const v = f32(this.env.light(x, y, z) / 15); return f32(v / f32(4 - f32(3 * v))); }
  /** светло ли у глаз (getLightLevelDependentMagicValue): 0…1 */
  magic() { const e = this.e; return this.m.shines ? 1 : this.shine(Math.floor(e.x), Math.floor(e.y + this.eye), Math.floor(e.z)); }
  value(x: number, y: number, z: number) {
    const own = this.m.value?.(this, x, y, z); if (own !== undefined) return own;
    if (!this.m.monster && y > this.env.minY && nm(this.env.get(x, y - 1, z)) === (this.m.likes ?? 'grass_block')) return 10;
    const c = f32(this.shine(x, y, z) - .5); return this.m.monster ? -c : c;
  }

  // ─── путь (PathNavigation, GroundPathNavigation) ───
  done() { return !this.path || this.path.next >= this.path.nodes.length; }
  canUpdate() { return this.m.nav ? this.m.nav !== 'swim' && !(this.m.nav === 'fly' && this.e.aboard !== undefined) || this.m.breach || this.e.water > 0 || this.e.lava > 0 : this.e.onGround || this.e.aboard !== undefined || this.e.water > 0 || this.e.lava > 0; }
  create(p: number[], reach: number): Path | null {
    if (this.steed) return this.steed.create(p, reach);
    if (this.m.climbs) this.climbTo = p;
    let [x, y, z] = p; const { get, minY } = this.env, air = (q: number) => q >= minY && !get(x, q, z); // findSurfacePosition
    if (this.m.nav || this.deep) { /* цель — как есть */ } else if (air(y)) { let q = y - 1; while (air(q)) q--; y = q + 1; } else while (y <= 1023 && this.solid(x, y, z)) y++;
    if (this.e.y < minY || !this.canUpdate()) return null;
    if (!this.done() && this.target && this.target[0] === x && this.target[1] === y && this.target[2] === z) return this.path;
    const r = findPath(this.walker(), [x, y, z], reach, Math.max(this.range, this.m.trek ?? 16)); this.target = [x, y, z]; this.reach = reach; this.resetTimeout(); return r;
  }
  /** до ближайшей из клеток (createPath со списком: цель — как есть, без поиска поверхности) */
  createTo(l: number[][], reach: number, len = Math.max(this.range, this.m.trek ?? 16)): Path | null {
    if (this.steed) return this.steed.createTo(l, reach, len);
    if (this.e.y < this.env.minY || !this.canUpdate()) return null; const t = this.target; if (!this.done() && t && l.some(c => c[0] === t[0] && c[1] === t[1] && c[2] === t[2])) return this.path;
    const r = findPath(this.walker(), l, reach, len); this.target = r.target; this.reach = reach; this.resetTimeout(); return r;
  }
  /** к сущности: пути нет (моб в воздухе) — старый остаётся */
  moveToward(p: number[], speed: number, reach = 1) { const n = this.create(p, reach); return !!n && this.walkOn(n, speed); }
  moveTo(p: number[], speed: number) { this.walkOn(this.create(p, 1), speed); }
  walkOn(n: Path | null, speed: number): boolean {
    if (this.steed) return this.steed.walkOn(n, speed);
    if (!n) { this.path = null; return false; }
    const o = this.path; if (!o || o.nodes.length !== n.nodes.length || !o.nodes.every((a, i) => a.x === n.nodes[i].x && a.y === n.nodes[i].y && a.z === n.nodes[i].z)) this.path = n;
    if (this.done()) return false;
    if (this.shade && !this.env.sky(Math.floor(this.e.x), Math.floor(this.e.y + .5), Math.floor(this.e.z))) { const l = this.path!.nodes, i = l.findIndex(q => this.env.sky(q.x, q.y, q.z)); if (i >= 0) l.length = i; if (!l.length) return false; } // trimPath: из тени на солнце не выходит
    this.sm = speed; this.stuckT = this.navT; this.stuckPos = this.pos(); return true;
  }
  /** блок с другой формой на пути (ServerLevel.sendBlockUpdated) — путь заново, но не чаще раза в секунду */
  blockChanged(x: number, y: number, z: number) {
    if (this.later || this.done()) return; const p = this.path!, l = p.nodes[p.nodes.length - 1], e = this.e, d = p.nodes.length - p.next;
    if ((x + .5 - (l.x + e.x) / 2) ** 2 + (y + .5 - (l.y + e.y) / 2) ** 2 + (z + .5 - (l.z + e.z) / 2) ** 2 < d * d) this.recompute();
  }
  recompute() {
    if (this.env.time() - this.lastPath <= 20 || !this.canUpdate()) this.later = true;
    else if (this.target) { this.path = null; this.path = this.create(this.target, this.reach); this.lastPath = this.env.time(); this.later = false; }
  }
  resetTimeout() { this.node = '0,0,0'; this.timer = 0; this.timeLimit = 0; this.stuck = false; }
  /** getTempMobPos: в воде — у поверхности */
  pos() {
    const e = this.e; if (this.m.nav) return [e.x, this.m.nav === 'fly' ? e.y : e.y + dims(e)[1] * .5, e.z]; let y = Math.floor(e.y + .5);
    if ((e.water > 0 || e.lava > 0) && this.m.swims) { const [x, y0, z] = this.cell(); y = y0; let n = 0; while (fluidOf(this.env.get(x, y, z) ?? undefined)) { y++; if (++n > 16) { y = y0; break; } } }
    return [e.x, y, e.z];
  }
  /** Path.getNextEntityPos: середина под шириной моба */
  at(i: number) { const n = this.path!.nodes[i], h = Math.trunc(f32(f32(dims(this.e)[0] * 2) + 1)) * .5; return [n.x + h, n.y, n.z + h]; }
  navigate() {
    if (this.m.climbs && this.done()) { // WallClimberNavigation: пути нет — прямо к цели, хоть по стене
      const c = this.climbTo, e = this.e, w = f32(dims(e)[0] * 2); if (!c) return;
      if (dist2(e, c[0] + .5, c[1] + .5, c[2] + .5) < w * w || e.y > c[1] && dist2(e, c[0] + .5, Math.floor(e.y) + .5, c[2] + .5) < w * w) { this.climbTo = null; return; }
      this.aimAt(c, this.sm); return;
    }
    this.navT++; if (this.later) this.recompute(); if (this.done()) return; const p = this.path!;
    if (this.canUpdate()) this.follow();
    else { const m = this.pos(), t = this.at(p.next); if (m[1] > t[1] && Math.floor(m[0]) === Math.floor(t[0]) && Math.floor(m[2]) === Math.floor(t[2])) p.next++; }
    if (this.done()) return; const t = this.at(this.path!.next); if (this.m.nav) return this.aimAt(t, this.sm); const c = t.map(Math.floor), under = c[1] - 1 < this.env.minY ? MOVING.floor : this.env.get(c[0], c[1] - 1, c[2]);
    this.aimAt([t[0], under ? floorLevel(this.env.get, this.env.minY, c[0], c[1], c[2]) : t[1], t[2]], this.sm);
  }
  /** followThePath: дошёл до точки или можно срезать — к следующей; застрял — бросить */
  follow() {
    const e = this.e, p = this.path!, w = f32(dims(e)[0] * 2), max = w > .75 ? w / 2 : f32(.75 - w / 2), n = p.nodes[p.next], m = this.pos();
    if (Math.abs(e.x - n.x - .5) < max && Math.abs(e.z - n.z - .5) < max && Math.abs(e.y - n.y) < (this.m.nav === 'swim' ? .5 : 1) || n.type !== PT.NEAR_FIRE && n.type !== PT.NEAR_DAMAGE && n.type !== PT.DOOR && !(this.m.frogs && n.type === PT.WATER_BORDER) && this.cut(m)) p.next++;
    if (this.navT - this.stuckT > 100) { const s = this.speed >= 1 ? this.speed : f32(this.speed * this.speed), th = f32(f32(s * 100) * .25); // doStuckDetection
      if ((m[0] - this.stuckPos[0]) ** 2 + (m[1] - this.stuckPos[1]) ** 2 + (m[2] - this.stuckPos[2]) ** 2 < f32(th * th)) { this.stuck = true; this.path = null; } else this.stuck = false; this.stuckT = this.navT; this.stuckPos = m; }
    if (this.done()) return; const q = this.path!.nodes[this.path!.next], k = q.x + ',' + q.y + ',' + q.z, time = this.env.time();
    if (k === this.node) this.timer += time - this.lastCheck; else { this.node = k; this.timeLimit = this.speed > 0 ? Math.hypot(m[0] - q.x - .5, m[1] - q.y, m[2] - q.z - .5) / this.speed * 20 : 0; }
    if (this.timeLimit > 0 && this.timer > this.timeLimit * 3) { this.resetTimeout(); this.path = null; } this.lastCheck = time;
  }
  cut(m: number[]) { // shouldTargetNextNodeInDirection
    const p = this.path!; if (p.next + 1 >= p.nodes.length) return false; const a = p.nodes[p.next], b = p.nodes[p.next + 1];
    const u = [a.x + .5 - m[0], a.y - m[1], a.z + .5 - m[2]], v = [b.x + .5 - m[0], b.y - m[1], b.z + .5 - m[2]], uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
    if (!(uu < 4)) return false; if (this.m.nav && (this.m.nav !== 'amphi' || this.e.water > 0 || this.e.lava > 0)) { const q = this.at(p.next), to = [q[0], q[1] + dims(this.e)[1] * .5, q[2]]; if (!this.env.blocked(m, to) && !(this.m.nav === 'fly' && this.wetWay(m, to))) return true; } // canMoveDirectly
    if (!(vv < uu) && !(uu < .5)) return false; const lu = Math.sqrt(uu), lv = Math.sqrt(vv); if (lu < 1e-5 || lv < 1e-5) return false; // Vec3.normalize: почти ноль — ноль
    return v[0] / lv * (u[0] / lu) + v[1] / lv * (u[1] / lu) + v[2] / lv * (u[2] / lu) < 0;
  }

  /** пересекает ли отрезок жидкость. ponytail: шагами по 0.1 — путь между соседними клетками короткий */
  private wetWay(a: number[], b: number[]) { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 10); for (let i = 0; i <= n; i++) { const [x, y, z] = a.map((v, k) => v + (b[k] - v) * (n ? i / n : 0)); if (fluidOf(this.env.get(Math.floor(x), Math.floor(y), Math.floor(z)) ?? undefined)) return true; } return false; }

  // ─── руль ───
  /** MoveControl.setWantedPosition */
  aimAt(p: number[], speed: number) { this.want = p; this.wantSpeed = this.m.pace?.(this, speed) ?? speed; if (this.op !== 'jump') this.op = 'move'; }
  setSpeed(v: number) { this.speed = this.zza = f32(v); }
  steer() { // MoveControl.tick
    const e = this.e;
    if (this.op === 'strafe') { // боком: вперёд-назад и вбок; некуда — вперёд
      this.op = 'wait'; const sp = f32(f32(.25) * f32(this.gait)); let [f, s] = this.side; const k = f32(sp / Math.max(1, f32(Math.sqrt(f32(f32(f * f) + f32(s * s)))))), a = f32(e.rot * f32(Math.PI / 180)), sn = msin(a), cs = mcos(a), xa = f32(f * k), za = f32(s * k);
      if (pathType(this.env.get, this.env.minY, Math.floor(e.x + f32(f32(xa * cs) - f32(za * sn))), Math.floor(e.y), Math.floor(e.z + f32(f32(za * cs) + f32(xa * sn)))) !== PT.WALKABLE) this.side = [f, s] = [1, 0];
      this.speed = sp; this.zza = f; this.xxa = s;
    } else if (this.op === 'move') {
      this.op = 'wait'; const xd = this.want[0] - e.x, zd = this.want[2] - e.z, yd = this.want[1] - e.y; if (xd * xd + yd * yd + zd * zd < f32(2.5000003e-7)) { this.zza = 0; return; }
      const d = clamp(wrap(f32(yawTo(xd, zd) - e.rot)), 90); let r = f32(e.rot + d); if (r < 0) r = f32(r + 360); else if (r > 360) r = f32(r - 360); e.rot = r; // rotlerp
      this.setSpeed(this.wantSpeed * this.gait); const y = Math.floor(e.y), s = this.block(0), c = y >= this.env.minY && s ? info(s)?.collision : null, top = c?.length ? Math.max(...c.map(b => b[4])) + .5 : 0, n = nm(s);
      if (yd > f32(e.step!) && xd * xd + zd * zd < Math.max(1, f32(dims(e)[0] * 2)) || c?.length && e.y < top + y && !/_door$|_fence$/.test(n)) { this.jump = true; this.op = 'jump'; }
    } else if (this.op === 'jump') { this.setSpeed(this.wantSpeed * this.gait); if (e.onGround || e.water > 0 || e.lava > 0) this.op = 'wait'; } else this.zza = 0;
  }
  lookAt(x: number, y: number, z: number, speed = this.m.quick ?? 10, pitch = this.m.nod ?? (this.e.pose ? 20 : 40)) { this.look = [x, y, z]; this.lookT = 2; this.lookSpeed = speed; this.lookPitch = pitch; }
  turnHead() { // LookControl.tick
    if (this.m.gaze) return this.m.gaze(this); const e = this.e, neck = this.m.neck ?? 75, own = this.m.heads?.(this); if (own === 'still') return; if (own !== 'keep') e.pitch = 0;
    if (this.lookT > 0) { this.lookT--; const x = this.look[0] - e.x, y = this.look[1] - (e.y + this.eye), z = this.look[2] - e.z, h = Math.sqrt(x * x + z * z), eps = f32(1e-5);
      if (Math.abs(z) > eps || Math.abs(x) > eps) e.head = towards(e.head, yawTo(x, z), this.lookSpeed); if (Math.abs(y) > eps || Math.abs(h) > eps) e.pitch = towards(e.pitch, f32(-(atan2(y, h) * DEG)), this.lookPitch); }
    else e.head = towards(e.head, e.yaw, 10);
    if (!this.done()) e.head = limit(e.head, e.yaw, neck);
  }
  /** BodyRotationControl.clientTick: идёт — тело по ходу; стоит — голова тянет тело за собой */
  turnBody() {
    const e = this.e, neck = this.m.neck ?? 75, x = e.x - e.xo, z = e.z - e.zo;
    if (x * x + z * z > f32(2.5000003e-7)) { e.yaw = e.rot; e.head = limit(e.head, e.yaw, neck); this.stableHead = e.head; this.stable = 0; return; }
    if (this.driven) return; // везёт моба (notCarryingMobPassengers)
    if (Math.abs(f32(e.head - this.stableHead)) > 15) { this.stable = 0; this.stableHead = e.head; e.yaw = limit(e.yaw, e.head, neck); }
    else if (++this.stable > 10) e.yaw = limit(e.yaw, e.head, f32(neck * f32(1 - Math.min(1, f32((this.stable - 10) / 10)))));
  }
}
