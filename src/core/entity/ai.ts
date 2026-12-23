// Поведение мобов (5е, шаг 2) — как в игре: цели по важности (GoalSelector: проверяются через тик), куда идти (LandRandomPos, DefaultRandomPos),
// путь (GroundPathNavigation), руль (MoveControl, LookControl, JumpControl) и поворот тела за головой (BodyRotationControl).
// Порядок обращений к случайному — тоже как в игре: сцены mob-* сходятся с записью тик в тик. Ум моба не сохраняется — после загрузки начинает заново (как в игре).
import { info, FLAG } from '../world/game.ts';
import { fluidOf } from '../world/fluid.ts';
import { GameRandom } from '../random.ts';
import { findPath, floorLevel, malusOf, pathType, PT, type Path, type Walker } from './path.ts';
import { box, boxesNear, dims, f32, nm, secTouch, type Ent, type Get } from './base.ts';
import { mcos, msin } from './xp.ts';
import type { Mob } from './mob.ts';

/** 180F / (float) Math.PI — одно число float */
const DEG = f32(180 / f32(Math.PI));
/** Mth.wrapDegrees, rotateIfNecessary, Control.rotateTowards */
const wrap = (a: number) => { a = f32(a % 360); if (a >= 180) a = f32(a - 360); if (a < -180) a = f32(a + 360); return a; }, clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
const limit = (base: number, target: number, max: number) => f32(target - clamp(wrap(f32(target - base)), max)), towards = (from: number, to: number, max: number) => f32(from + clamp(wrap(f32(to - from)), max));
/** Mth.atan2 — по таблице игры */
const ASIN = Array.from({ length: 257 }, (_, i) => Math.asin(i / 256)), COS = ASIN.map(Math.cos), BIAS = 2 ** 44, B = new DataView(new ArrayBuffer(8));
export function atan2(y: number, x: number) {
  const d2 = x * x + y * y, ny = y < 0, nx = x < 0; if (ny) y = -y; if (nx) x = -x; const steep = y > x; if (steep) [x, y] = [y, x];
  B.setFloat64(0, d2); B.setBigInt64(0, 6910469410427058090n - (B.getBigInt64(0) >> 1n)); const q = B.getFloat64(0), rinv = q * (1.5 - .5 * d2 * q * q); x *= rinv; y *= rinv;
  const yp = BIAS + y; B.setFloat64(0, yp); const i = B.getInt32(4), sd = y * COS[i] - x * (yp - BIAS); let t = ASIN[i] + (6 + sd * sd) * sd * .16666666666666666;
  if (steep) t = Math.PI / 2 - t; if (nx) t = Math.PI - t; return ny ? -t : t;
}
const yawTo = (dx: number, dz: number) => f32(f32(atan2(dz, dx) * DEG) - 90);

export type AiEnv = { get: Get, minY: number, time: () => number, player: () => Ent | null, /** глаза игрока над ногами */ eye: () => number, /** глаза моба над ногами */ eyeOf: (e: Mob) => number, /** свет в клетке 0…15 */ light: (x: number, y: number, z: number) => number,
  /** что у игрока в руках (без minecraft:) */ hold: () => string[], /** мобы того же вида рядом: [полукоробка по ширине, по высоте] */ kin: (e: Mob, w: number, h: number, type?: RegExp) => Mob[], /** убегает ли (PanicGoal) */ panics: (e: Mob) => boolean, /** родился детёныш */ birth: (a: Mob, b: Mob) => void,
  /** луч между точками упирается в блок */ blocked: (a: number[], b: number[]) => boolean, /** овца съела траву: в своей клетке или дёрн под ней */ eat: (e: Mob, x: number, y: number, z: number, below: boolean) => void,
  /** игрока не трогать: творческий режим или мирная сложность */ safe: () => boolean, /** живой моб по номеру */ find: (id: number) => Mob | null, /** ночь: монстры не горят */ night: () => boolean, /** над клеткой открытое небо */ sky: (x: number, y: number, z: number) => boolean, /** сложность 0…3 */ diff: () => number,
  /** зовёт соседей (alertOthers) */ alert: (e: Mob, foe: number, range: number) => void, /** ударил (doHurtTarget) */ strike: (e: Mob, t: Ent) => void, /** заражённый блок сломать — вылезет чешуйница */ hatch: (x: number, y: number, z: number) => void, /** чешуйница спряталась в камень */ hide: (e: Mob, x: number, y: number, z: number) => void, /** скелет выстрелил */ shoot: (e: Mob, t: Ent) => void,
  /** взгляд игрока (поворот, наклон); на голове тыква — null */ gaze: () => number[] | null, /** переместиться на пол под точкой (randomTeleport) */ warp: (e: Mob, x: number, y: number, z: number) => boolean, /** эндермен: взять блок из клетки, поставить свой */ grab: (e: Mob, x: number, y: number, z: number) => void, put: (e: Mob, x: number, y: number, z: number) => void, /** кто последним ранил игрока и кого последним ударил он: номер моба и тик */ feud: () => { by: { id: number, at: number } | null, hit: { id: number, at: number } | null }, /** игрок в этой коробке */ touches: (b: number[]) => boolean, /** волк отряхивается: высота звука */ shook: (e: Mob, pitch: number) => void, /** разозлился от взгляда — кричит */ stare: (e: Mob) => void };
/** чем виды отличаются (EntityTypes, registerGoals): скорость, во сколько раз быстрее убегает, гуляет, на сколько блоков смотрит */
export type Mind = { speed: number, panic?: number, stroll: number, look: number, float: boolean, eats?: boolean, monster?: boolean, malus?: Record<number, number>, range?: number, /** чем кормить (и на что идёт), во сколько раз быстрее идёт за едой и за мамой */ food?: RegExp, tempt?: number, follow?: number, /** сначала смотрит, потом гуляет (Zombie.registerGoals) */ lookFirst?: boolean, /** как нападает */ hunt?: 'zombie' | 'bow' | 'creeper' | 'spider' | 'silverfish' | 'endermite' | 'enderman' | 'wolf' | 'cat', /** приручается (TamableAnimal) */ tame?: boolean, maxHp?: number, /** болотник и иссушённый: перерыв между выстрелами длиннее */ slowBow?: boolean, /** тело поворачивается сразу за ходом (чешуйница, эндермит) */ worm?: boolean, /** любимый блок вместо дёрна */ likes?: string };
const MOVE = 1, LOOK = 2, JUMP = 4, TARGET = 8;
/** Mob.DEFAULT_ATTACK_REACH: насколько дальше своей коробки достаёт */
const SIDES = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
const REACH = Math.sqrt(f32(2.04)) - f32(.6);
const d2 = (o: { x: number, y: number, z: number }, x: number, y: number, z: number) => (o.x - x) ** 2 + (o.y - y) ** 2 + (o.z - z) ** 2, foot = (o: Ent) => [Math.floor(o.x), Math.floor(o.y), Math.floor(o.z)];
type Goal = { prio: number, flags: number, on: boolean, every?: boolean, can: () => boolean, go: () => boolean, start?: () => void, stop?: () => void, tick?: () => void };

/** камни, в которых живут чешуйницы (InfestedBlock) */
export const HOST = /^(stone|cobblestone|stone_bricks|mossy_stone_bricks|cracked_stone_bricks|chiseled_stone_bricks|deepslate)$/;
const EDIBLE = /^(short_grass|fern|short_dry_grass|tall_dry_grass)$/;
export class Brain {
  rnd: GameRandom; xxa = 0; zza = 0; speed = 0; jumping = false; noJump = 0; noAction = 0; /** когда напугали (тик мира) */ scared = -1e9; /** сколько ещё жуёт траву */ eating = 0; first = true; wet = false;
  private e: Mob; private env: AiEnv; private m: Mind; private eyeOf: () => number; private goals: Goal[] = []; /** выбор цели (targetSelector) — раньше остальных */ private hunts: Goal[] = []; private lock: (Goal | null)[] = [null, null, null, null];
  /** волк: идёт за хозяином — вода не помеха; просит еду; мокрый; отряхивается (−1 — нет) */ /** кошка: лежит, крадётся, бежит, идёт за рыбой */ lying = false; sneaks = false; runs = false; lured = false; private wade = false; begs = false; soaked = false; shake = -1; private shakeO = 0; private aim: number | null = null; /** эндермен: злой (рот открыт), на него смотрели, когда сменил цель, когда кричал; злость (NeutralMob): на кого и до какого тика */ creepy = false; stared = false; private changedAt = 0; private stareAt = -1e9; private angryAt: number | null = null; private angryTo = -1; /** кто ранил последним (lastHurtByMob) и на каком своём тике */ hurtBy: { id: number, at: number } | null = null; private seen = new Map<number, boolean>();
  /** руки подняты (isAggressive), сколько раз ударил, натягивает лук (тиков, −1 — нет), крипер шипит (1) или гаснет (−1), паук упёрся в стену — лезет */ angry = false; swings = 0; pull = -1; swell = -1; climbing = false; /** крипера подожгли огнивом */ lit = false; /** чешуйница ранена: через сколько проверок разбудит соседок */ friends = 0; private shade = false; private climbTo: number[] | null = null; private side = [0, 0];
  // PathNavigation
  path: Path | null = null; private sm = 1; private target: number[] | null = null; private reach = 1; private navT = 0; private stuckT = 0; private stuckPos = [0, 0, 0]; private node = '0,0,0'; private timer = 0; private lastCheck = 0; private timeLimit = 0; private later = false; private lastPath = 0;
  // MoveControl, LookControl, JumpControl, BodyRotationControl
  private op: 'wait' | 'move' | 'jump' | 'strafe' = 'wait'; private want = [0, 0, 0]; private wantSpeed = 0; private look = [0, 0, 0]; private lookT = 0; private lookSpeed = 10; private lookPitch = 40; private jump = false; private stable = 0; private stableHead = 0;

  constructor(e: Mob, env: AiEnv, m: Mind, eyeOf: () => number, seed: number) {
    this.e = e; this.env = env; this.m = m; this.eyeOf = eyeOf; this.rnd = new GameRandom(BigInt(Math.floor(seed))); const r = this.rnd;
    const add = (prio: number, flags: number, g: Omit<Goal, 'prio' | 'flags' | 'on'>) => { this.goals.push({ prio, flags, on: false, ...g }); };
    const stroll = (prio = 6, p = f32(.001)) => { let to: number[] | null = null; add(prio, MOVE, { // WaterAvoidingRandomStrollGoal: в среднем раз в 6 секунд
      can: () => this.noAction < 100 && r.int(60) === 0 && !!(to = e.water > 0 ? this.land(15, 7) ?? this.anywhere(10, 7) : r.float() >= p ? this.land(10, 7) : this.anywhere(10, 7)),
      go: () => !this.done(), start: () => { this.moveTo(to!, m.stroll); }, stop: () => { this.path = null; } }); };
    if (m.float) add(0, JUMP, { every: true, can: () => e.water > (this.eye < .4 ? 0 : .4) || e.lava > 0, go: () => e.water > (this.eye < .4 ? 0 : .4) || e.lava > 0, tick: () => { if (r.float() < f32(.8)) this.jump = true; } }); // FloatGoal
    if (m.panic) { let to: number[] | null = null; add(1, MOVE, { can: () => env.time() - this.scared <= 40 && !!(to = this.anywhere(5, 4)), go: () => !this.done(), start: () => { this.moveTo(to!, m.panic!); }, tick: () => { if (m.tame && !e.sit && this.farOwner()) this.toOwner(); } }); } // PanicGoal
    const far = (o: Ent) => (o.x - e.x) ** 2 + (o.y - e.y) ** 2 + (o.z - e.z) ** 2;
    const breed = (prio: number, speed = 1) => { let mate: Mob | null = null, t = 0; add(prio, MOVE | LOOK, { // BreedGoal: влюблённые идут друг к другу и смотрят; через 3 секунды рядом — детёныш
        can: () => { if (e.love <= 0 || m.tame && !e.tame) return false; mate = null; let d = Infinity; for (const o of env.kin(e, 8, 8)) if (o !== e && o.hp > 0 && far(o) <= 64 && o.love > 0 && (!m.tame || o.tame && !o.pose) && !env.panics(o) && far(o) < d) { mate = o; d = far(o); } return !!mate; },
        go: () => mate!.hp > 0 && !mate!.removed && mate!.love > 0 && t < 60, stop: () => { mate = null; t = 0; },
        tick: () => { this.lookAt(mate!.x, mate!.y + this.env.eyeOf(mate!), mate!.z, 10); this.moveToward(foot(mate!), speed); if (++t >= 30 && far(mate!) < 9) env.birth(e, mate!); } }); };
    if (m.food && !m.tame) {
      breed(2);
      { let calm = 0; const near = () => { if (calm > 0) { calm--; return false; } const p = env.player(); return !!p && far(p) <= 100 && env.hold().some(h => m.food!.test(h)); }; // TemptGoal: видит еду ближе 10 блоков — идёт; убрали — 5 секунд не реагирует
        add(3, MOVE | LOOK, { can: near, go: near, stop: () => { this.path = null; calm = 50; }, tick: () => { const p = env.player(); if (!p) return; this.lookAt(p.x, p.y + env.eye(), p.z, 95); if (far(p) < 6.25) this.path = null; else this.moveToward(foot(p), m.tempt!); } }); }
      { let mum: Mob | null = null, t = 0; add(4, 0, { // FollowParentGoal: детёныш дальше 3 блоков от взрослого — за ним
        can: () => { if (e.age >= 0) return false; mum = null; let d = Infinity; for (const o of env.kin(e, 8, 4)) if (o.age >= 0 && !(far(o) > d)) { d = far(o); mum = o; } return !!mum && d >= 9; },
        go: () => e.age < 0 && mum!.hp > 0 && !mum!.removed && far(mum!) >= 9 && far(mum!) <= 256, start: () => { t = 0; }, stop: () => { mum = null; }, tick: () => { if (--t <= 0) { t = 5; this.moveToward(foot(mum!), m.follow!); } } }); }
    }
    if (m.eats) add(5, MOVE | LOOK | JUMP, { can: () => r.int(e.age < 0 ? 25 : 500) === 0 && (EDIBLE.test(nm(this.block(0))) || nm(this.block(-1)) === 'grass_block'), go: () => this.eating > 0, start: () => { this.eating = 20; this.path = null; }, stop: () => { this.eating = 0; }, // EatBlockGoal
      tick: () => { this.eating = Math.max(0, this.eating - 1); if (this.eating !== 2) return; const [x, y, z] = this.cell(); if (EDIBLE.test(nm(this.block(0)))) env.eat(e, x, y, z, false); else if (nm(this.block(-1)) === 'grass_block') env.eat(e, x, y - 1, z, true); } });
    const watch = (prio = 7) => { let t = 0; const near = () => { const p = env.player(); return p && (p.x - e.x) ** 2 + (p.y - e.y) ** 2 + (p.z - e.z) ** 2; }; // LookAtPlayerGoal
      add(prio, LOOK, { can: () => { if (r.float() >= f32(.02)) return false; const p = env.player(), d = near(); return d !== null && d <= m.look * m.look && !env.blocked([e.x, e.y + this.eye, e.z], [p!.x, p!.y + env.eye(), p!.z]); }, go: () => { const d = near(); return d !== null && d <= m.look * m.look && t > 0; },
        start: () => { t = Math.ceil((40 + r.int(40)) / 2); }, tick: () => { const p = env.player(); if (p) { this.lookAt(p.x, p.y + env.eye(), p.z); t--; } } }); };
    const idle = (prio = 8) => { let t = 0, x = 0, z = 0; add(prio, MOVE | LOOK, { every: true, can: () => r.float() < f32(.02), go: () => t >= 0, start: () => { const a = Math.PI * 2 * r.double(); x = Math.cos(a); z = Math.sin(a); t = 20 + r.int(20); }, tick: () => { t--; this.lookAt(e.x + x, e.y + this.eye, e.z + z); } }); }; // RandomLookAroundGoal
    if (m.hunt) this.hunter(add, stroll, watch, idle, breed); else { stroll(); watch(); idle(); }
  }

  // ─── монстры: кого и как бьют (5е, шаг 4) ───
  /** Wolf.isAngry */
  get mad() { return this.angryTo > this.env.time(); }
  /** хозяин — всегда игрок (getOwner) */
  private owner() { return this.e.tame ? this.env.player() : null; }
  private farOwner() { const o = this.owner(); return !!o && d2(o, this.e.x, this.e.y, this.e.z) >= 144; }
  /** TamableAnimal.tryToTeleportToOwner: 10 попыток встать в 2–3 блоках от него */
  private toOwner() {
    const o = this.owner(), r = this.rnd, e = this.e, { get, minY } = this.env; if (!o) return; const c = foot(o);
    for (let i = 0; i < 10; i++) { const X = r.int(7) - 3, Z = r.int(7) - 3; if (Math.abs(X) < 2 && Math.abs(Z) < 2) continue; const x = c[0] + X, y = c[1] + r.int(3) - 1, z = c[2] + Z;
      if (pathType(get, minY, x, y, z) !== PT.WALKABLE || /_leaves$/.test(nm(get(x, y - 1, z)))) continue; const q = this.cell(), a = box(e).map((v, k) => v + [x, y, z][k % 3] - q[k % 3]);
      if (boxesNear(get, minY, a, [0, 0, 0]).some(b => b[0] < a[3] - 1e-7 && b[3] > a[0] + 1e-7 && b[1] < a[4] - 1e-7 && b[4] > a[1] + 1e-7 && b[2] < a[5] - 1e-7 && b[5] > a[2] + 1e-7)) continue;
      e.x = e.xo = x + .5; e.y = e.yo = y; e.z = e.zo = z + .5; e.path = []; secTouch(e); this.path = null; return; }
  }
  /** приручён, сел или встал: путь и цель забыты */
  calm() { this.path = null; this.foe = null; this.jumping = false; }
  /** DefaultRandomPos.getPosAway: наугад в сторону от p (до 90° в обе стороны) */
  private away(p: Ent, h: number, v: number) {
    const e = this.e, r = this.rnd, { get, minY } = this.env, w = this.walker(), mid = atan2(e.z - p.z, e.x - p.x) - f32(Math.PI / 2); let best = -Infinity, pos: number[] | null = null;
    for (let i = 0; i < 10; i++) { const a = mid + f32(f32(2 * r.float()) - 1) * f32(Math.PI / 2), d = Math.sqrt(r.double()) * h * f32(Math.sqrt(2)), X = -d * Math.sin(a), Z = d * Math.cos(a); if (Math.abs(X) > h || Math.abs(Z) > h) continue;
      const Y = r.int(2 * v + 1) - v, x = Math.floor(Math.floor(X) + e.x), y = Math.floor(Y + e.y), z = Math.floor(Math.floor(Z) + e.z); if (y < minY || !this.solidUnder(x, y, z) || malusOf(w, pathType(get, minY, x, y, z)) !== 0) continue;
      const q = this.value(x, y, z); if (q > best) { best = q; pos = [x, y, z]; } }
    return pos;
  }
  /** getTarget: цель, если жива и трогать можно */
  /** цель: номер моба, −1 — игрок (setTarget) */
  get foe() { return this.aim; }
  set foe(v: number | null) { this.aim = v; if (this.m.hunt !== 'enderman') return; const e = this.e; // Enderman.setTarget
    if (v === null) { this.changedAt = 0; this.creepy = this.stared = false; } else { this.changedAt = e.tickCount; if (!this.creepy) { this.creepy = true; if (this.stared && e.tickCount >= this.stareAt + 400) { this.stareAt = e.tickCount; this.env.stare(e); } } } }
  /** скорость: злой эндермен быстрее */
  private get gait() { const v = this.m.speed + (this.creepy ? f32(.15) : 0); return this.runs ? v * (1 + f32(.3)) : v; }
  /** NeutralMob.updatePersistentAnger: злится, пока есть цель, и ещё 20–39 секунд после */
  anger() {
    const was = this.angryAt, calm = () => { this.hurtBy = this.angryAt = this.foe = null; this.angryTo = -1; };
    if (this.foe !== null && this.foe >= 0 && !this.enemy() && was === this.foe) return calm();
    const t = this.enemy(); if (t) { this.angryAt = this.foe; this.angryTo = this.env.time() + 400 + this.rnd.int(381); }
    if (was !== null && !(this.angryTo > this.env.time()) && !(t && this.foe === -1)) calm(); if (was === -1 && this.env.safe()) calm();
  }
  /** Enderman.isBeingStaredBy (isLookingAtMe): игрок смотрит ему в глаза */
  private staredAt(p: Ent) {
    const g = this.env.gaze(); if (!g) return false; const R = f32(Math.PI / 180), a = f32(g[1] * R), b = f32(-f32(g[0]) * R), k = mcos(a), v = [f32(msin(b) * k), -msin(a), f32(mcos(b) * k)], e = this.e, o = [p.x, this.eyesOf(p), p.z], to = [e.x, e.y + this.eye, e.z], d = to.map((q, i) => q - o[i]), l = Math.hypot(d[0], d[1], d[2]), n = Math.hypot(v[0], v[1], v[2]);
    return (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / l / n > 1 - .025 / l && l <= 128 && !this.env.blocked(o, to);
  }
  /** Enderman.teleport: наугад до 32 блоков */
  teleport() { const e = this.e, r = this.rnd; if (e.hp <= 0) return false; const x = e.x + (r.double() - .5) * 64, y = e.y + (r.int(64) - 32), z = e.z + (r.double() - .5) * 64; return this.warp(x, y, z); }
  private warp(x: number, y: number, z: number) { if (!this.env.warp(this.e, x, y, z)) return false; this.path = null; return true; }
  private teleportTo(t: Ent) { const e = this.e, r = this.rnd, d = [e.x - t.x, e.y + dims(e)[1] * .5 - this.eyesOf(t), e.z - t.z], l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); const x = e.x + (r.double() - .5) * 8 - d[0] / l * 16, y = e.y + (r.int(16) - 8) - d[1] / l * 16, z = e.z + (r.double() - .5) * 8 - d[2] / l * 16; return this.warp(x, y, z); }
  /** Mob.lookAt: повернуться сразу, но не больше чем на max */
  private face(t: Ent, max: number) { const e = this.e, x = t.x - e.x, z = t.z - e.z; e.pitch = towards(e.pitch, f32(-f32(atan2(this.eyesOf(t) - (e.y + this.eye), Math.sqrt(x * x + z * z)) * DEG)), max); e.rot = towards(e.rot, yawTo(x, z), max); }
  /** Enderman.customServerAiStep: днём под открытым небом успокаивается и перемещается */
  private daylight() { const e = this.e; if (this.env.night() || e.tickCount < this.changedAt + 600) return; const br = this.magic(), c = foot(e); if (br > .5 && this.env.sky(c[0], c[1], c[2]) && f32(this.rnd.float() * 30) < f32(f32(br - f32(.4)) * 2)) { this.foe = null; this.teleport(); } }
  enemy(id = this.foe): Ent | null { return id === null ? null : id < 0 ? this.env.safe() || this.e.tame ? null : this.env.player() : this.env.find(id); }
  private eyesOf(t: Ent) { return t.y + (t.kind === 'mob' ? this.env.eyeOf(t as Mob) : this.env.eye()); }
  /** Sensing.hasLineOfSight: раз за тик */
  private see(t: Ent) { let v = this.seen.get(t.id); if (v === undefined) { const e = this.e; this.seen.set(t.id, v = d2(t, e.x, e.y, e.z) <= 16384 && !this.env.blocked([e.x, e.y + this.eye, e.z], [t.x, this.eyesOf(t), t.z])); } return v; }
  /** isWithinMeleeAttackRange */
  private near(t: Ent) { const a = box(this.e), b = box(t); return a[0] - REACH < b[3] && a[3] + REACH > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] - REACH < b[5] && a[5] + REACH > b[2]; }
  private hunter(add: (prio: number, flags: number, g: Omit<Goal, 'prio' | 'flags' | 'on'>) => void, stroll: (prio: number, p?: number) => void, watch: (p: number) => void, idle: (p: number) => void, breed: (p: number, speed?: number) => void) {
    const { e, env, m, rnd: r } = this, far = (o: Ent) => d2(o, e.x, e.y, e.z), range = m.range ?? 16, spider = m.hunt === 'spider';
    const hunt = (prio: number, g: Omit<Goal, 'prio' | 'flags' | 'on'>) => { this.hunts.push({ prio, flags: TARGET, on: false, ...g }); };
    /** TargetGoal.canContinueToUse: далеко или давно не видно — бросает */
    const keep = (st: { un: number, lim: number, id: number | null }, must = true) => { const t = this.enemy() ?? this.enemy(st.id); if (!t || far(t) > range * range) return false; if (!must || this.see(t)) st.un = 0; else if (++st.un > st.lim) return false; this.foe = t.id; return true; };
    const avenge = (prio: number) => { const st = { un: 0, lim: 150, id: null as number | null }; let at = 0; hunt(prio, { // HurtByTargetGoal: кто ударил — тот и цель; зомби зовёт соседей
      can: () => { const h = this.hurtBy; return !!h && h.at !== at && !!this.enemy(h.id); }, go: () => keep(st), stop: () => { this.foe = st.id = null; },
      start: () => { const h = this.hurtBy!; this.foe = st.id = h.id; at = h.at; st.un = 0; if (m.hunt === 'zombie' || m.worm || m.tame) env.alert(e, h.id, range); } }); };
    const player = (prio: number, ok = () => true) => { const st = { un: 0, lim: 30, id: null }; hunt(prio, { // NearestAttackableTargetGoal<Player>; паук на свету не нападает
      can: () => { if (spider && this.magic() >= .5 || r.int(5) !== 0 || env.safe() || !ok()) return false; const p = env.player(); if (!p || e.tame) return false; const h = env.eye(), d = Math.max(range * (h > 1 && h < 1.5 ? .8 : 1), 2); return far(p) <= d * d && this.see(p); }, // присел — заметен на 20 % ближе (по высоте глаз)
      go: () => keep(st), start: () => { this.foe = -1; st.un = 0; }, stop: () => { this.foe = null; } }); };
    /** жителей, големов и черепах ещё нет: ищет впустую, но случайное тратит */
    const others = (prio: number) => hunt(prio, { can: () => { if (!spider || this.magic() < .5) r.int(5); return false; }, go: () => false });
    /** NearestAttackableTargetGoal: ближайший моб вида, которого видно */
    const prey = (prio: number, type: RegExp, wild = false, must = true) => { const st = { un: 0, lim: 30, id: null as number | null }; let t: Mob | null = null; hunt(prio, {
      can: () => { if (wild && e.tame || r.int(5) !== 0) return false; t = null; // NonTameRandomTargetGoal: приручённый не охотится
        for (const o of env.kin(e, range, range, type)) if (o.hp > 0 && far(o) <= range * range && this.see(o) && (!t || d2(o, e.x, e.y + this.eye, e.z) < d2(t, e.x, e.y + this.eye, e.z))) t = o; return !!t; },
      go: () => wild ? !!t && t.hp > 0 && !t.removed && far(t) <= range * range && this.see(t) : keep(st, must), start: () => { this.foe = t!.id; st.un = 0; }, stop: () => { this.foe = null; } }); };
    /** LeapAtTargetGoal */
    const leap = (prio: number) => add(prio, JUMP | MOVE, { can: () => { const t = this.enemy(); if (!t) return false; const d = far(t); return !(d < 4 || d > 16) && e.onGround && r.int(3) === 0; }, go: () => !e.onGround,
      start: () => { const t = this.enemy()!; let x = t.x - e.x, z = t.z - e.z; const l = x * x + z * z; if (l > 1e-7) { const k = Math.sqrt(l); x = x / k * .4 + e.vx * .2; z = z / k * .4 + e.vz * .2; } e.vx = x; e.vy = f32(.4); e.vz = z; } });
    /** AvoidEntityGoal: увидел ближе dist — уходит (шагом, ближе 7 блоков — быстрее) */
    const avoid = (prio: number, type: RegExp | 'player', dist: number, walk: number, run: number) => { let t: Ent | null = null, path: Path | null = null; add(prio, MOVE, {
      can: () => { t = null; if (type === 'player') { const p = e.tame || env.safe() ? null : env.player(), h = env.eye(), k = h > 1 && h < 1.5 ? .8 : 1; if (p) { const a = box(e); if (env.touches([a[0] - dist, a[1] - 3, a[2] - dist, a[3] + dist, a[4] + 3, a[5] + dist]) && far(p) <= (dist * k) ** 2 && this.see(p)) t = p; } }
        else for (const o of env.kin(e, dist, 3, type)) if (o.hp > 0 && far(o) <= dist * dist && this.see(o) && (!t || far(o) < far(t))) t = o; if (!t) return false; const p = this.away(t, 16, 7);
        if (!p || d2(t, p[0] + .5, p[1], p[2] + .5) < far(t)) return false; path = this.create(p, 0); return !!path; }, go: () => !(type === 'player' && e.tame) && !this.done(), start: () => { this.walkOn(path, walk); }, stop: () => { t = null; }, tick: () => { this.sm = far(t!) < 49 ? run : walk; } }); };
    const melee = (prio: number, always = false) => { let last = -1e9, path: Path | null = null, at = [0, 0, 0], again = 0, hit = 0, arms = 0; add(prio, MOVE | LOOK, { every: true, // MeleeAttackGoal, ZombieAttackGoal, SpiderAttackGoal
      can: () => { const time = env.time(); if (time - last < 20) return false; last = time; const t = this.enemy(); if (!t) return false; path = this.create(foot(t), 0); return !!path || this.near(t); },
      go: () => { if (spider && this.magic() >= .5 && r.int(100) === 0) { this.foe = null; return false; } return !!this.enemy() && (always || !this.done()); },
      start: () => { this.walkOn(path, 1); this.angry = true; again = hit = arms = 0; }, stop: () => { this.angry = false; this.path = null; },
      tick: () => { const t = this.enemy(); if (t) {
        this.lookAt(t.x, this.eyesOf(t), t.z, 30, 30); again = Math.max(again - 1, 0);
        if ((always || this.see(t)) && again <= 0 && (!at[0] && !at[1] && !at[2] || d2(t, at[0], at[1], at[2]) >= 1 || r.float() < f32(.05))) { at = [t.x, t.y, t.z]; again = 4 + r.int(7); const d = far(t); if (d > 1024) again += 10; else if (d > 256) again += 5; if (!this.moveToward(foot(t), 1, 0)) again += 15; }
        hit = Math.max(hit - 1, 0); if (hit <= 0 && this.near(t) && this.see(t)) { hit = 20; this.swings++; if (m.hunt !== 'creeper') env.strike(e, t); } }
        if (m.hunt === 'zombie') { arms++; this.angry = arms >= 5 && hit < 10; } } }); };
    if (m.hunt === 'zombie') {
      { let next = 0; add(4, MOVE | JUMP, { can: () => { if (next > 0) next--; else next = Math.ceil((200 + r.int(200)) / 2); return false; }, go: () => false }); } // ZombieAttackTurtleEggGoal: яиц черепах не топчет — ищет впустую
      watch(8); idle(8); melee(3); stroll(7); avenge(1); player(2); others(3); others(3); others(5);
    } else if (m.hunt === 'bow') {
      add(2, 0, { can: () => !env.night(), go: () => !env.night(), start: () => { this.shade = true; }, stop: () => { this.shade = false; } }); // RestrictSunGoal
      { let to: number[] | null = null; add(3, MOVE, { can: () => { to = null; if (this.enemy() || env.night() || !((e.fire ?? 0) > 0)) return false; const c = foot(e); if (!env.sky(c[0], c[1], c[2])) return false; // FleeSunGoal: горит — ищет тень
        for (let i = 0; i < 10; i++) { const x = c[0] + r.int(20) - 10, y = c[1] + r.int(6) - 3, z = c[2] + r.int(20) - 10; if (!env.sky(x, y, z) && this.value(x, y, z) < 0) { to = [x, y, z]; return true; } } return false; }, go: () => !this.done(), start: () => { this.moveTo(to!, 1); } }); }
      avoid(3, /^wolf$/, 6, 1, 1.2); stroll(5); watch(6); idle(6);
      { let wait = -1, seen = 0, cw = false, back = false, st = -1; const R2 = 225; add(4, MOVE | LOOK, { every: true, can: () => !!this.enemy(), go: () => !!this.enemy() || !this.done(), start: () => { this.angry = true; }, stop: () => { this.angry = false; seen = 0; wait = -1; this.pull = -1; }, // RangedBowAttackGoal
        tick: () => { const t = this.enemy(); if (!t) return; const d = far(t), see = this.see(t); if (see !== seen > 0) seen = 0; if (see) seen++; else seen--;
          if (!(d > R2) && seen >= 20) { this.path = null; st++; } else { this.moveToward(foot(t), 1); st = -1; }
          if (st >= 20) { if (r.float() < .3) cw = !cw; if (r.float() < .3) back = !back; st = 0; }
          if (st > -1) { if (d > R2 * .75) back = false; else if (d < R2 * .25) back = true; this.op = 'strafe'; this.side = [back ? -.5 : .5, cw ? .5 : -.5];
            this.face(t, 30); } else this.lookAt(t.x, this.eyesOf(t), t.z, 30, 30); // Mob.lookAt
          if (this.pull >= 0) { if (!see && seen < -60) this.pull = -1; else if (see && this.pull >= 20) { this.pull = -1; env.shoot(e, t); wait = m.slowBow ? env.diff() === 3 ? 50 : 70 : env.diff() === 3 ? 20 : 40; } }
          else if (--wait <= 0 && seen >= -60) this.pull = 0; } }); }
      avenge(1); player(2); others(3); others(3);
    } else if (m.hunt === 'creeper') {
      { let id: number | null = null; add(2, MOVE, { every: true, can: () => { const t = this.enemy(); return this.swell > 0 || !!t && far(t) < 9; }, go: () => { const t = this.enemy(); return this.swell > 0 || !!t && far(t) < 9; }, start: () => { this.path = null; id = this.foe; }, stop: () => { id = null; }, // SwellGoal
        tick: () => { const t = this.enemy(id); this.swell = !t || far(t) > 49 || !this.see(t) ? -1 : 1; } }); }
      avoid(3, /^cat$/, 6, 1, 1.2); melee(4); stroll(5); watch(6); idle(6); player(1); avenge(2);
    } else if (m.hunt === 'wolf' || m.hunt === 'cat') { const cat = m.hunt === 'cat';
      add(2, JUMP | MOVE, { can: () => { if (!e.sit && !e.tame || e.water > 0 || !e.onGround) return false; const o = this.owner(); return !o ? true : far(o) < 144 && env.feud().by ? false : !!e.sit; }, go: () => !!e.sit, start: () => { this.path = null; e.pose = true; }, stop: () => { e.pose = false; } }); // SitWhenOrderedToGoal
      if (cat) { // CatTemptGoal: рыба в руке; ближе 6 блоков пугается, если игрок шевельнулся или повернулся, — пока не привыкла
        let calm = 0, at = [0, 0, 0], rot = [0, 0], trust = false; const near = () => { if (calm > 0) { calm--; return false; } const p = env.player(); return !!p && far(p) <= 100 && env.hold().some(h => m.food!.test(h)) && !e.tame; };
        add(4, MOVE | LOOK, { can: near, go: () => { const p = env.player(); if (!p) return false; if (!trust) { const g = env.gaze() ?? rot; if (far(p) < 36) { if (d2(p, at[0], at[1], at[2]) > .010000000000000002 || Math.abs(g[1] - rot[1]) > 5 || Math.abs(g[0] - rot[0]) > 5) return false; } else at = [p.x, p.y, p.z]; rot = [...g]; } return near(); },
          start: () => { const p = env.player()!; at = [p.x, p.y, p.z]; this.lured = true; }, stop: () => { this.path = null; calm = 50; this.lured = false; },
          tick: () => { const p = env.player(); if (!p) return; this.lookAt(p.x, this.eyesOf(p), p.z, 95); if (far(p) < 6.25) this.path = null; else this.moveToward(foot(p), .6); if (!trust && r.int(300) === 0) trust = true; else if (r.int(250) === 0) trust = false; } });
      } else { leap(4); melee(5, true); }
      /** MoveToBlockGoal: ищет блок в 8 клетках, идёт на него и сидит (лежит) минуту-другую */
      const perch = (prio: number, speed: number, from: number, high: number, bed: boolean) => { let next = 0, tries = 0, stay = 0, at: number[] | null = null; // CatLieOnBlockGoal, CatSitOnBlockGoal
        const ok = (x: number, y: number, z: number) => { const s = env.get(x, y, z), n = nm(s); return /_bed$/.test(n) ? (bed || !/part=head/.test(s!)) && !env.get(x, y + 1, z) : !bed && (n === 'chest' || n === 'furnace' && /lit=true/.test(s!)) && !env.get(x, y + 1, z); };
        const find = () => { const c = foot(e), go = (v: number) => v > 0 ? -v : 1 - v; for (let y = from; y <= high; y = go(y)) for (let q = 0; q < 8; q++) for (let x = 0; x <= q; x = go(x)) for (let z = x < q && x > -q ? q : 0; z <= q; z = go(z)) if (ok(c[0] + x, c[1] + y - 1, c[2] + z)) { at = [c[0] + x, c[1] + y - 1, c[2] + z]; return true; } return false; };
        const go = () => this.moveTo([at![0], at![1] + 1, at![2]], speed);
        add(prio, JUMP | MOVE, { every: true, can: () => { if (!e.tame || e.sit || bed && this.lying) return false; if (next > 0) { next--; return false; } next = bed ? 40 : Math.ceil((200 + r.int(200)) / 2); return find(); }, go: () => tries >= -stay && tries <= 1200 && ok(at![0], at![1], at![2]),
          start: () => { go(); tries = 0; stay = r.int(r.int(1200) + 1200) + 1200; e.pose = false; }, stop: () => { if (bed) this.lying = false; else e.pose = false; },
          tick: () => { const on = d2(e, at![0] + .5, at![1] + 1.5, at![2] + .5) < 1; if (on) tries--; else if (++tries % 40 === 0) go(); if (bed) { e.pose = false; this.lying = on; } else e.pose = on; } }); };
      if (cat) perch(5, 1.1, -2, 6, true);
      { let t = 0; add(6, MOVE | LOOK, { can: () => { const o = this.owner(); return !!o && !e.sit && far(o) >= 100; }, go: () => { const o = this.owner(); return !this.done() && !e.sit && !!o && far(o) > (cat ? 25 : 4); }, start: () => { t = 0; this.wade = true; }, stop: () => { this.path = null; this.wade = false; }, // FollowOwnerGoal
        tick: () => { const o = this.owner(); if (!o) return; const gone = this.farOwner(); if (!gone) this.lookAt(o.x, this.eyesOf(o), o.z); if (--t <= 0) { t = 5; if (gone) this.toOwner(); else this.moveToward(foot(o), 1); } } }); }
      if (cat) { perch(7, .8, 0, 1, false); breed(10, .8); stroll(11, f32(1.0000001e-5)); watch(12); avoid(4, 'player', 16, .8, 1.33); // ponytail: охота на кроликов — когда появятся кролики; спать у хозяина — когда он сможет лечь в кровать
        for (let i = 0; i < 2; i++) hunt(1, { can: () => { if (!e.tame) r.int(5); return false; }, go: () => false }); return; }
      breed(7); stroll(8);
      { let t = 0; const asks = () => env.hold().some(h => h === 'bone' || m.food!.test(h)); add(9, LOOK, { can: () => { const p = env.player(); return !!p && far(p) <= 64 && this.see(p) && asks(); }, go: () => { const p = env.player(); return !!p && far(p) <= 64 && t > 0 && asks(); }, // BegGoal
        start: () => { this.begs = true; t = Math.ceil((40 + r.int(40)) / 2); }, stop: () => { this.begs = false; }, tick: () => { const p = env.player(); if (p) this.lookAt(p.x, this.eyesOf(p), p.z); t--; } }); }
      watch(10); idle(10);
      for (const [prio, who] of [[1, 'by'], [2, 'hit']] as const) { const st = { un: 0, lim: 0, id: null as number | null }; let at = 0; hunt(prio, { // OwnerHurtByTargetGoal, OwnerHurtTargetGoal: за хозяина
        can: () => { if (!e.tame || e.sit || !this.owner()) return false; const f = env.feud()[who], t = f && env.find(f.id); return !!f && f.at !== at && !!t && t !== e && this.see(t) && t.type !== 'creeper' && !t.tame; }, go: () => keep(st, false), stop: () => { this.foe = st.id = null; },
        start: () => { const f = env.feud()[who]!; this.foe = st.id = f.id; at = f.at; } }); }
      avenge(3); player(4, () => this.angryAt === -1); prey(5, /^(sheep|rabbit|fox)$/, true);
      hunt(6, { can: () => { if (!e.tame) r.int(5); return false; }, go: () => false }); prey(7, /^(skeleton|stray|bogged|parched|wither_skeleton)$/, false, false); // черепах ещё нет
    } else if (m.hunt === 'enderman') {
      { let t: Ent | null = null; const can = () => { t = this.foe === -1 ? this.enemy() : null; return !!t && far(t) <= 256 && this.staredAt(t); }; add(1, JUMP | MOVE, { can, go: can, start: () => { this.path = null; }, tick: () => { this.lookAt(t!.x, this.eyesOf(t!), t!.z); } }); } // EndermanFreezeWhenLookedAt: смотришь — стоит
      melee(2); stroll(7, 0); watch(8); idle(8);
      { const can = () => !!e.carry && r.int(1000) === 0; add(10, 0, { can, go: can, tick: () => { const x = Math.floor(e.x - 1 + r.double() * 2), y = Math.floor(e.y + r.double() * 2), z = Math.floor(e.z - 1 + r.double() * 2); env.put(e, x, y, z); } }); } // EndermanLeaveBlockGoal
      { const can = () => !e.carry && r.int(10) === 0; add(11, 0, { can, go: can, tick: () => { const x = Math.floor(e.x - 2 + r.double() * 4), y = Math.floor(e.y + r.double() * 3), z = Math.floor(e.z - 2 + r.double() * 4); env.grab(e, x, y, z); } }); } // EndermanTakeBlockGoal
      { let wait: Ent | null = null, on = false, aggro = 0, tp = 0; const mad = (p: Ent) => !env.safe() && (this.staredAt(p) || this.angryAt === -1); // EndermanLookForPlayerGoal: посмотрел в глаза — через 5 тиков нападает
        hunt(1, { can: () => { const p = env.player(); wait = p && mad(p) && far(p) <= range * range && this.see(p) ? p : null; return !!wait; },
          go: () => { const p = env.player(); if (wait) { if (!p || !mad(p)) return false; wait = p; this.face(p, 10); return true; } return on && !!p && !env.safe(); },
          start: () => { aggro = 3; tp = 0; this.stared = true; }, stop: () => { wait = null; on = false; this.foe = null; },
          tick: () => { if (!this.enemy()) on = false; const p = env.player();
            if (wait) { if (--aggro <= 0) { wait = null; on = true; this.foe = -1; } }
            else if (on && p) { if (this.staredAt(p)) { if (far(p) < 16) this.teleport(); tp = 0; } else if (far(p) > 256 && tp++ >= 15 && this.teleportTo(p)) tp = 0; } } }); }
      avenge(2); prey(3, /^endermite$/);
    } else if (m.hunt === 'endermite') { melee(2); stroll(3); watch(7); idle(8); avenge(1); player(2);
    } else if (m.hunt === 'silverfish') {
      add(3, 0, { can: () => this.friends > 0, go: () => this.friends > 0, tick: () => { if (--this.friends > 0) return; const c = foot(e), next = (o: number) => (o <= 0 ? 1 : 0) - o; // SilverfishWakeUpFriendsGoal: 0, 1, −1, 2, −2…
        for (let y = 0; y <= 5 && y >= -5; y = next(y)) for (let x = 0; x <= 10 && x >= -10; x = next(x)) for (let z = 0; z <= 10 && z >= -10; z = next(z)) if (/^infested_/.test(nm(env.get(c[0] + x, c[1] + y, c[2] + z)))) { env.hatch(c[0] + x, c[1] + y, c[2] + z); if (r.int(2)) return; } } });
      melee(4);
      { let at: number[] | null = null, to: number[] | null = null; const cell = () => [Math.floor(e.x), Math.floor(e.y + .5), Math.floor(e.z)]; add(5, MOVE, { // SilverfishMergeWithStoneGoal: гуляет или прячется в соседний камень
        can: () => { if (this.enemy() || !this.done()) return false; at = null; if (r.int(5) === 0) { const d = SIDES[r.int(6)], q = cell().map((v, i) => v + d[i]); if (HOST.test(nm(env.get(q[0], q[1], q[2])))) { at = q; return true; } }
          return this.noAction < 100 && r.int(5) === 0 && !!(to = this.anywhere(10, 7)); }, go: () => !at && !this.done(), start: () => { if (at) env.hide(e, at[0], at[1], at[2]); else this.moveTo(to!, 1); }, stop: () => { this.path = null; } }); }
      avenge(1); player(2);
    } else {
      leap(3); melee(4, true); stroll(5); watch(6); idle(6); avenge(1); player(2); others(3);
    }
  }

  private get eye() { return this.eyeOf(); }
  private cell() { return [Math.floor(this.e.x), Math.floor(this.e.y), Math.floor(this.e.z)]; }
  private block(dy: number) { const [x, y, z] = this.cell(); return this.env.get(x, y + dy, z); }
  private walker(): Walker { return { get: this.env.get, minY: this.env.minY, e: this.e, inFluid: this.e.water > 0 || this.e.lava > 0, float: this.m.float, malus: this.wade ? { ...this.m.malus, [PT.WATER]: 0 } : this.m.malus, range: (this.m.range ?? 16) * 16, drop: this.maxDrop() }; }
  /** getMaxFallDistance: за целью спрыгнет и выше 3 блоков — сколько здоровья не жалко */
  private maxDrop() { const e = this.e, hp = e.tame && e.type === 'wolf' ? 40 : this.m.maxHp ?? 20; if (!this.enemy()) return 3; return 3 + (this.m.hunt === 'creeper' ? Math.floor(e.hp - 1) : Math.max(0, Math.trunc(f32(e.hp - f32(hp * f32(.33)))) - (3 - this.env.diff()) * 4)); }

  // ─── цели (GoalSelector) ───
  private stop(g: Goal) { if (g.on) { g.on = false; g.stop?.(); } }
  private run(all: boolean, list = this.goals) { for (const g of list) if (g.on && (all || g.every)) g.tick?.(); }
  private select(list = this.goals) {
    for (const g of list) if (g.on && !g.go()) this.stop(g);
    for (let i = 0; i < 4; i++) if (this.lock[i] && !this.lock[i]!.on) this.lock[i] = null;
    for (const g of list) { if (g.on) continue; const mine = [0, 1, 2, 3].filter(i => g.flags & 1 << i);
      if (!mine.every(i => !this.lock[i] || g.prio < this.lock[i]!.prio) || !g.can()) continue;
      for (const i of mine) { if (this.lock[i]) this.stop(this.lock[i]!); this.lock[i] = g; } if (!g.on) { g.on = true; g.start?.(); } }
    this.run(true, list);
  }
  /** Wolf.aiStep и Wolf.tick: вышел из воды и остановился — отряхивается 2 секунды */
  dry(wet: boolean) {
    const e = this.e, r = this.rnd; if (this.soaked && this.shake < 0 && this.done() && e.onGround) this.shake = this.shakeO = 0; this.anger(); if (e.hp <= 0) { this.soaked = false; this.shake = -1; return; }
    if (wet) { this.soaked = true; this.shake = -1; return; } if (this.shake < 0) return;
    if (this.shake === 0) this.env.shook(e, f32(f32(f32(r.float() - r.float()) * f32(.2)) + 1));
    this.shakeO = this.shake; this.shake = f32(this.shake + f32(.05)); if (this.shakeO >= 2) { this.soaked = false; this.shake = -1; this.shakeO = 0; }
    if (this.shake > f32(.4)) for (let n = Math.trunc(f32(msin(f32(f32(this.shake - f32(.4)) * f32(Math.PI))) * 7)); n > 0; n--) { r.float(); r.float(); }
  }
  /** Mob.serverAiStep */
  step() {
    const e = this.e; if (this.m.monster && this.magic() > .5) this.noAction += 2; this.noAction++; this.seen.clear();
    if ((e.tickCount + e.id) % 2 !== 0 && e.tickCount > 1) this.run(false); else { this.select(this.hunts); this.select(); }
    this.navigate(); if (this.m.hunt === 'enderman') this.daylight(); if (this.m.hunt === 'cat') { const v = this.op === 'move' ? this.wantSpeed : 0; this.sneaks = v === .6; this.runs = v === 1.33; } // Cat.customServerAiStep: по скорости — крадётся или бежит
    this.steer(); this.turnHead(); this.jumping = this.jump; this.jump = false;
  }

  // ─── куда пойти (RandomPos): 10 попыток, лучшая по весу клетки (животные любят траву) ───
  private pick(h: number, v: number, land: boolean) {
    const { e, env, rnd: r } = this, { get, minY } = env, w = this.walker(); let best = -Infinity, pos: number[] | null = null;
    for (let i = 0; i < 10; i++) {
      const dx = r.int(2 * h + 1) - h, dy = r.int(2 * v + 1) - v, dz = r.int(2 * h + 1) - h, x = Math.floor(dx + e.x), z = Math.floor(dz + e.z); let y = Math.floor(dy + e.y);
      if (y < minY || !this.solidUnder(x, y, z)) continue;
      if (land) { while (y <= 1023 && this.solid(x, y, z)) y++; if (fluidOf(get(x, y, z) ?? undefined)?.t === 'water') continue; } // movePosUpOutOfSolid
      if (malusOf(w, pathType(get, minY, x, y, z)) !== 0) continue;
      const q = this.value(x, y, z); if (q > best) { best = q; pos = [x, y, z]; }
    }
    return pos;
  }
  private land(h: number, v: number) { return this.pick(h, v, true); }
  private anywhere(h: number, v: number) { return this.pick(h, v, false); }
  private solid(x: number, y: number, z: number) { if (y < this.env.minY) return true; const s = this.env.get(x, y, z); return !!s && !!((info(s)?.flags ?? 0) & FLAG.solid); }
  /** isStableDestination: под клеткой — сплошной блок (isSolidRender: непрозрачный и целый) */
  private solidUnder(x: number, y: number, z: number) { if (y - 1 < this.env.minY) return true; const s = this.env.get(x, y - 1, z), i = s ? info(s) : null; if (!i || !(i.flags & FLAG.occlude)) return false; const o = i.occlusion; return o.length === 1 && o[0].every((v, j) => v === (j < 3 ? -.5 : .5)); }
  /** getWalkTargetValue: животные — дёрн 10, иначе по свету; монстры — чем темнее, тем лучше */
  private shine(x: number, y: number, z: number) { const v = f32(this.env.light(x, y, z) / 15); return f32(v / f32(4 - f32(3 * v))); }
  /** светло ли у глаз (getLightLevelDependentMagicValue): 0…1 */
  magic() { const e = this.e; return this.shine(Math.floor(e.x), Math.floor(e.y + this.eye), Math.floor(e.z)); }
  private value(x: number, y: number, z: number) {
    if (this.m.hunt === 'enderman') return 0;
    if (!this.m.monster && y > this.env.minY && nm(this.env.get(x, y - 1, z)) === (this.m.likes ?? 'grass_block')) return 10;
    if (this.m.hunt === 'silverfish' && HOST.test(nm(this.env.get(x, y - 1, z)))) return 10;
    const c = f32(this.shine(x, y, z) - .5); return this.m.monster ? -c : c;
  }

  // ─── путь (PathNavigation, GroundPathNavigation) ───
  get panics() { return this.goals.some(g => g.on && g.prio === 1); }
  done() { return !this.path || this.path.next >= this.path.nodes.length; }
  private canUpdate() { return this.e.onGround || this.e.water > 0 || this.e.lava > 0; }
  private create(p: number[], reach: number) {
    if (this.m.hunt === 'spider') this.climbTo = p;
    let [x, y, z] = p; const { get, minY } = this.env, air = (q: number) => q >= minY && !get(x, q, z); // findSurfacePosition
    if (air(y)) { let q = y - 1; while (air(q)) q--; y = q + 1; } else while (y <= 1023 && this.solid(x, y, z)) y++;
    if (this.e.y < minY || !this.canUpdate()) return null;
    if (!this.done() && this.target && this.target[0] === x && this.target[1] === y && this.target[2] === z) return this.path;
    const r = findPath(this.walker(), [x, y, z], reach, Math.max(this.m.range ?? 16, 16)); this.target = [x, y, z]; this.reach = reach; this.resetTimeout(); return r;
  }
  /** к сущности: пути нет (моб в воздухе) — старый остаётся */
  private moveToward(p: number[], speed: number, reach = 1) { const n = this.create(p, reach); return !!n && this.walkOn(n, speed); }
  moveTo(p: number[], speed: number) { this.walkOn(this.create(p, 1), speed); }
  private walkOn(n: Path | null, speed: number) {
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
  private recompute() {
    if (this.env.time() - this.lastPath <= 20 || !this.canUpdate()) this.later = true;
    else if (this.target) { this.path = null; this.path = this.create(this.target, this.reach); this.lastPath = this.env.time(); this.later = false; }
  }
  private resetTimeout() { this.node = '0,0,0'; this.timer = 0; this.timeLimit = 0; }
  /** getTempMobPos: в воде — у поверхности */
  private pos() {
    const e = this.e; let y = Math.floor(e.y + .5);
    if ((e.water > 0 || e.lava > 0) && this.m.float) { const [x, y0, z] = this.cell(); y = y0; let n = 0; while (fluidOf(this.env.get(x, y, z) ?? undefined)) { y++; if (++n > 16) { y = y0; break; } } }
    return [e.x, y, e.z];
  }
  /** Path.getNextEntityPos: середина под шириной моба */
  private at(i: number) { const n = this.path!.nodes[i], h = Math.trunc(f32(f32(dims(this.e)[0] * 2) + 1)) * .5; return [n.x + h, n.y, n.z + h]; }
  private navigate() {
    if (this.m.hunt === 'spider' && this.done()) { // WallClimberNavigation: пути нет — прямо к цели, хоть по стене
      const c = this.climbTo, e = this.e, w = f32(dims(e)[0] * 2); if (!c) return;
      if (d2(e, c[0] + .5, c[1] + .5, c[2] + .5) < w * w || e.y > c[1] && d2(e, c[0] + .5, Math.floor(e.y) + .5, c[2] + .5) < w * w) { this.climbTo = null; return; }
      this.want = c; this.wantSpeed = this.sm; if (this.op !== 'jump') this.op = 'move'; return;
    }
    this.navT++; if (this.later) this.recompute(); if (this.done()) return; const p = this.path!;
    if (this.canUpdate()) this.follow();
    else { const m = this.pos(), t = this.at(p.next); if (m[1] > t[1] && Math.floor(m[0]) === Math.floor(t[0]) && Math.floor(m[2]) === Math.floor(t[2])) p.next++; }
    if (this.done()) return; const t = this.at(this.path!.next), c = t.map(Math.floor), under = c[1] - 1 < this.env.minY ? true : this.env.get(c[0], c[1] - 1, c[2]);
    this.want = [t[0], under ? floorLevel(this.env.get, this.env.minY, c[0], c[1], c[2]) : t[1], t[2]]; this.wantSpeed = this.sm; if (this.op !== 'jump') this.op = 'move';
  }
  /** followThePath: дошёл до точки или можно срезать — к следующей; застрял — бросить */
  private follow() {
    const e = this.e, p = this.path!, w = f32(dims(e)[0] * 2), max = w > .75 ? w / 2 : f32(.75 - w / 2), n = p.nodes[p.next], m = this.pos();
    if (Math.abs(e.x - n.x - .5) < max && Math.abs(e.z - n.z - .5) < max && Math.abs(e.y - n.y) < 1 || n.type !== PT.NEAR_FIRE && n.type !== PT.NEAR_DAMAGE && n.type !== PT.DOOR && this.cut(m)) p.next++;
    if (this.navT - this.stuckT > 100) { const s = this.speed >= 1 ? this.speed : f32(this.speed * this.speed), th = f32(f32(s * 100) * .25); // doStuckDetection
      if ((m[0] - this.stuckPos[0]) ** 2 + (m[1] - this.stuckPos[1]) ** 2 + (m[2] - this.stuckPos[2]) ** 2 < f32(th * th)) this.path = null; this.stuckT = this.navT; this.stuckPos = m; }
    if (this.done()) return; const q = this.path!.nodes[this.path!.next], k = q.x + ',' + q.y + ',' + q.z, time = this.env.time();
    if (k === this.node) this.timer += time - this.lastCheck; else { this.node = k; this.timeLimit = this.speed > 0 ? Math.hypot(m[0] - q.x - .5, m[1] - q.y, m[2] - q.z - .5) / this.speed * 20 : 0; }
    if (this.timeLimit > 0 && this.timer > this.timeLimit * 3) { this.resetTimeout(); this.path = null; } this.lastCheck = time;
  }
  private cut(m: number[]) { // shouldTargetNextNodeInDirection
    const p = this.path!; if (p.next + 1 >= p.nodes.length) return false; const a = p.nodes[p.next], b = p.nodes[p.next + 1];
    const u = [a.x + .5 - m[0], a.y - m[1], a.z + .5 - m[2]], v = [b.x + .5 - m[0], b.y - m[1], b.z + .5 - m[2]], uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
    if (!(uu < 4) || !(vv < uu) && !(uu < .5)) return false; const lu = Math.sqrt(uu), lv = Math.sqrt(vv); if (lu < 1e-5 || lv < 1e-5) return false; // Vec3.normalize: почти ноль — ноль
    return v[0] / lv * (u[0] / lu) + v[1] / lv * (u[1] / lu) + v[2] / lv * (u[2] / lu) < 0;
  }

  // ─── руль ───
  private setSpeed(v: number) { this.speed = this.zza = f32(v); }
  private steer() { // MoveControl.tick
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
  private lookAt(x: number, y: number, z: number, speed = 10, pitch = this.e.pose ? 20 : 40) { this.look = [x, y, z]; this.lookT = 2; this.lookSpeed = speed; this.lookPitch = pitch; }
  private turnHead() { // LookControl.tick
    const e = this.e; e.pitch = 0;
    if (this.lookT > 0) { this.lookT--; const x = this.look[0] - e.x, y = this.look[1] - (e.y + this.eye), z = this.look[2] - e.z, h = Math.sqrt(x * x + z * z), eps = f32(1e-5);
      if (Math.abs(z) > eps || Math.abs(x) > eps) e.head = towards(e.head, yawTo(x, z), this.lookSpeed); if (Math.abs(y) > eps || Math.abs(h) > eps) e.pitch = towards(e.pitch, f32(-(atan2(y, h) * DEG)), this.lookPitch); }
    else e.head = towards(e.head, e.yaw, 10);
    if (!this.done()) e.head = limit(e.head, e.yaw, 75);
  }
  /** BodyRotationControl.clientTick: идёт — тело по ходу; стоит — голова тянет тело за собой */
  turnBody() {
    const e = this.e, x = e.x - e.xo, z = e.z - e.zo;
    if (x * x + z * z > f32(2.5000003e-7)) { e.yaw = e.rot; e.head = limit(e.head, e.yaw, 75); this.stableHead = e.head; this.stable = 0; return; }
    if (Math.abs(f32(e.head - this.stableHead)) > 15) { this.stable = 0; this.stableHead = e.head; e.yaw = limit(e.yaw, e.head, 75); }
    else if (++this.stable > 10) e.yaw = limit(e.yaw, e.head, f32(75 * f32(1 - Math.min(1, f32((this.stable - 10) / 10)))));
  }
}
