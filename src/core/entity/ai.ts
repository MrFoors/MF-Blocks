// Поведение мобов (5е, шаг 2) — как в игре: цели по важности (GoalSelector: проверяются через тик), куда идти (LandRandomPos, DefaultRandomPos),
// путь (GroundPathNavigation), руль (MoveControl, LookControl, JumpControl) и поворот тела за головой (BodyRotationControl).
// Порядок обращений к случайному — тоже как в игре: сцены mob-* сходятся с записью тик в тик. Ум моба не сохраняется — после загрузки начинает заново (как в игре).
import { info, FLAG } from '../world/game.ts';
import { fluidOf } from '../world/fluid.ts';
import { GameRandom } from '../random.ts';
import { findPath, floorLevel, malusOf, pathType, PT, type Path, type Walker } from './path.ts';
import { dims, f32, nm, type Ent, type Get } from './base.ts';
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
  /** что у игрока в руках (без minecraft:) */ hold: () => string[], /** мобы того же вида рядом: [полукоробка по ширине, по высоте] */ kin: (e: Mob, w: number, h: number) => Mob[], /** убегает ли (PanicGoal) */ panics: (e: Mob) => boolean, /** родился детёныш */ birth: (a: Mob, b: Mob) => void,
  /** луч между точками упирается в блок */ blocked: (a: number[], b: number[]) => boolean, /** овца съела траву: в своей клетке или дёрн под ней */ eat: (e: Mob, x: number, y: number, z: number, below: boolean) => void };
/** чем виды отличаются (EntityTypes, registerGoals): скорость, во сколько раз быстрее убегает, гуляет, на сколько блоков смотрит */
export type Mind = { speed: number, panic?: number, stroll: number, look: number, float: boolean, eats?: boolean, monster?: boolean, malus?: Record<number, number>, range?: number, /** чем кормить (и на что идёт), во сколько раз быстрее идёт за едой и за мамой */ food?: RegExp, tempt?: number, follow?: number, /** сначала смотрит, потом гуляет (Zombie.registerGoals) */ lookFirst?: boolean };
const MOVE = 1, LOOK = 2, JUMP = 4;
type Goal = { prio: number, flags: number, on: boolean, every?: boolean, can: () => boolean, go: () => boolean, start?: () => void, stop?: () => void, tick?: () => void };

const EDIBLE = /^(short_grass|fern|short_dry_grass|tall_dry_grass)$/;
export class Brain {
  rnd: GameRandom; xxa = 0; zza = 0; speed = 0; jumping = false; noJump = 0; noAction = 0; /** когда напугали (тик мира) */ scared = -1e9; /** сколько ещё жуёт траву */ eating = 0; first = true; wet = false;
  private e: Mob; private env: AiEnv; private m: Mind; private eyeOf: () => number; private goals: Goal[] = []; private lock: (Goal | null)[] = [null, null, null];
  // PathNavigation
  path: Path | null = null; private sm = 1; private target: number[] | null = null; private reach = 1; private navT = 0; private stuckT = 0; private stuckPos = [0, 0, 0]; private node = '0,0,0'; private timer = 0; private lastCheck = 0; private timeLimit = 0; private later = false; private lastPath = 0;
  // MoveControl, LookControl, JumpControl, BodyRotationControl
  private op: 'wait' | 'move' | 'jump' = 'wait'; private want = [0, 0, 0]; private wantSpeed = 0; private look = [0, 0, 0]; private lookT = 0; private lookSpeed = 10; private jump = false; private stable = 0; private stableHead = 0;

  constructor(e: Mob, env: AiEnv, m: Mind, eyeOf: () => number, seed: number) {
    this.e = e; this.env = env; this.m = m; this.eyeOf = eyeOf; this.rnd = new GameRandom(BigInt(Math.floor(seed))); const r = this.rnd;
    const add = (prio: number, flags: number, g: Omit<Goal, 'prio' | 'flags' | 'on'>) => { this.goals.push({ prio, flags, on: false, ...g }); };
    const stroll = () => { let to: number[] | null = null; add(6, MOVE, { // WaterAvoidingRandomStrollGoal: в среднем раз в 6 секунд
      can: () => this.noAction < 100 && r.int(60) === 0 && !!(to = e.water > 0 ? this.land(15, 7) ?? this.anywhere(10, 7) : r.float() >= f32(.001) ? this.land(10, 7) : this.anywhere(10, 7)),
      go: () => !this.done(), start: () => { this.moveTo(to!, m.stroll); }, stop: () => { this.path = null; } }); };
    if (m.float) add(0, JUMP, { every: true, can: () => e.water > (this.eye < .4 ? 0 : .4) || e.lava > 0, go: () => e.water > (this.eye < .4 ? 0 : .4) || e.lava > 0, tick: () => { if (r.float() < f32(.8)) this.jump = true; } }); // FloatGoal
    if (m.panic) { let to: number[] | null = null; add(1, MOVE, { can: () => env.time() - this.scared <= 40 && !!(to = this.anywhere(5, 4)), go: () => !this.done(), start: () => { this.moveTo(to!, m.panic!); } }); } // PanicGoal
    const far = (o: Ent) => (o.x - e.x) ** 2 + (o.y - e.y) ** 2 + (o.z - e.z) ** 2, foot = (o: Ent) => [Math.floor(o.x), Math.floor(o.y), Math.floor(o.z)];
    if (m.food) {
      { let mate: Mob | null = null, t = 0; add(2, MOVE | LOOK, { // BreedGoal: влюблённые идут друг к другу и смотрят; через 3 секунды рядом — детёныш
        can: () => { if (e.love <= 0) return false; mate = null; let d = Infinity; for (const o of env.kin(e, 8, 8)) if (o !== e && o.hp > 0 && far(o) <= 64 && o.love > 0  && !env.panics(o) && far(o) < d) { mate = o; d = far(o); } return !!mate; },
        go: () => mate!.hp > 0 && !mate!.removed && mate!.love > 0 && t < 60, stop: () => { mate = null; t = 0; },
        tick: () => { this.lookAt(mate!.x, mate!.y + this.env.eyeOf(mate!), mate!.z, 10); this.moveToward(foot(mate!), 1); if (++t >= 30 && far(mate!) < 9) env.birth(e, mate!); } }); }
      { let calm = 0; const near = () => { if (calm > 0) { calm--; return false; } const p = env.player(); return !!p && far(p) <= 100 && env.hold().some(h => m.food!.test(h)); }; // TemptGoal: видит еду ближе 10 блоков — идёт; убрали — 5 секунд не реагирует
        add(3, MOVE | LOOK, { can: near, go: near, stop: () => { this.path = null; calm = 50; }, tick: () => { const p = env.player(); if (!p) return; this.lookAt(p.x, p.y + env.eye(), p.z, 95); if (far(p) < 6.25) this.path = null; else this.moveToward(foot(p), m.tempt!); } }); }
      { let mum: Mob | null = null, t = 0; add(4, 0, { // FollowParentGoal: детёныш дальше 3 блоков от взрослого — за ним
        can: () => { if (e.age >= 0) return false; mum = null; let d = Infinity; for (const o of env.kin(e, 8, 4)) if (o.age >= 0 && !(far(o) > d)) { d = far(o); mum = o; } return !!mum && d >= 9; },
        go: () => e.age < 0 && mum!.hp > 0 && !mum!.removed && far(mum!) >= 9 && far(mum!) <= 256, start: () => { t = 0; }, stop: () => { mum = null; }, tick: () => { if (--t <= 0) { t = 5; this.moveToward(foot(mum!), m.follow!); } } }); }
    }
    if (m.eats) add(5, MOVE | LOOK | JUMP, { can: () => r.int(e.age < 0 ? 25 : 500) === 0 && (EDIBLE.test(nm(this.block(0))) || nm(this.block(-1)) === 'grass_block'), go: () => this.eating > 0, start: () => { this.eating = 20; this.path = null; }, stop: () => { this.eating = 0; }, // EatBlockGoal
      tick: () => { this.eating = Math.max(0, this.eating - 1); if (this.eating !== 2) return; const [x, y, z] = this.cell(); if (EDIBLE.test(nm(this.block(0)))) env.eat(e, x, y, z, false); else if (nm(this.block(-1)) === 'grass_block') env.eat(e, x, y - 1, z, true); } });
    if (!m.lookFirst) stroll();
    { let t = 0; const near = () => { const p = env.player(); return p && (p.x - e.x) ** 2 + (p.y - e.y) ** 2 + (p.z - e.z) ** 2; }; // LookAtPlayerGoal
      add(7, LOOK, { can: () => { if (r.float() >= f32(.02)) return false; const p = env.player(), d = near(); return d !== null && d <= m.look * m.look && !env.blocked([e.x, e.y + this.eye, e.z], [p!.x, p!.y + env.eye(), p!.z]); }, go: () => { const d = near(); return d !== null && d <= m.look * m.look && t > 0; },
        start: () => { t = Math.ceil((40 + r.int(40)) / 2); }, tick: () => { const p = env.player(); if (p) { this.lookAt(p.x, p.y + env.eye(), p.z); t--; } } }); }
    { let t = 0, x = 0, z = 0; add(m.monster ? 7 : 8, MOVE | LOOK, { every: true, can: () => r.float() < f32(.02), go: () => t >= 0, start: () => { const a = Math.PI * 2 * r.double(); x = Math.cos(a); z = Math.sin(a); t = 20 + r.int(20); }, tick: () => { t--; this.lookAt(e.x + x, e.y + this.eye, e.z + z); } }); } // RandomLookAroundGoal
    if (m.lookFirst) stroll();
  }
  private get eye() { return this.eyeOf(); }
  private cell() { return [Math.floor(this.e.x), Math.floor(this.e.y), Math.floor(this.e.z)]; }
  private block(dy: number) { const [x, y, z] = this.cell(); return this.env.get(x, y + dy, z); }
  private walker(): Walker { return { get: this.env.get, minY: this.env.minY, e: this.e, inFluid: this.e.water > 0 || this.e.lava > 0, float: this.m.float, malus: this.m.malus, range: (this.m.range ?? 16) * 16 }; }

  // ─── цели (GoalSelector) ───
  private stop(g: Goal) { if (g.on) { g.on = false; g.stop?.(); } }
  private run(all: boolean) { for (const g of this.goals) if (g.on && (all || g.every)) g.tick?.(); }
  private select() {
    for (const g of this.goals) if (g.on && !g.go()) this.stop(g);
    for (let i = 0; i < 3; i++) if (this.lock[i] && !this.lock[i]!.on) this.lock[i] = null;
    for (const g of this.goals) { if (g.on) continue; const mine = [0, 1, 2].filter(i => g.flags & 1 << i);
      if (!mine.every(i => !this.lock[i] || g.prio < this.lock[i]!.prio) || !g.can()) continue;
      for (const i of mine) { if (this.lock[i]) this.stop(this.lock[i]!); this.lock[i] = g; } if (!g.on) { g.on = true; g.start?.(); } }
    this.run(true);
  }
  /** Mob.serverAiStep */
  step() {
    const e = this.e; this.noAction++;
    if ((e.tickCount + e.id) % 2 !== 0 && e.tickCount > 1) this.run(false); else this.select();
    this.navigate(); this.steer(); this.turnHead(); this.jumping = this.jump; this.jump = false;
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
  private value(x: number, y: number, z: number) {
    if (!this.m.monster && y > this.env.minY && nm(this.env.get(x, y - 1, z)) === 'grass_block') return 10;
    const v = f32(this.env.light(x, y, z) / 15), c = f32(f32(v / f32(4 - f32(3 * v))) - .5); return this.m.monster ? -c : c;
  }

  // ─── путь (PathNavigation, GroundPathNavigation) ───
  get panics() { return this.goals.some(g => g.on && g.prio === 1); }
  done() { return !this.path || this.path.next >= this.path.nodes.length; }
  private canUpdate() { return this.e.onGround || this.e.water > 0 || this.e.lava > 0; }
  private create(p: number[], reach: number) {
    let [x, y, z] = p; const { get, minY } = this.env, air = (q: number) => q >= minY && !get(x, q, z); // findSurfacePosition
    if (air(y)) { let q = y - 1; while (air(q)) q--; y = q + 1; } else while (y <= 1023 && this.solid(x, y, z)) y++;
    if (this.e.y < minY || !this.canUpdate()) return null;
    if (!this.done() && this.target && this.target[0] === x && this.target[1] === y && this.target[2] === z) return this.path;
    const r = findPath(this.walker(), [x, y, z], reach, Math.max(this.m.range ?? 16, 16)); this.target = [x, y, z]; this.reach = reach; this.resetTimeout(); return r;
  }
  /** к сущности: пути нет (моб в воздухе) — старый остаётся */
  private moveToward(p: number[], speed: number) { this.moveTo(p, speed, true); }
  moveTo(p: number[], speed: number, keep = false) {
    const n = this.create(p, 1); if (!n) { if (!keep) this.path = null; return; }
    const o = this.path; if (!o || o.nodes.length !== n.nodes.length || !o.nodes.every((a, i) => a.x === n.nodes[i].x && a.y === n.nodes[i].y && a.z === n.nodes[i].z)) this.path = n;
    if (this.done()) return; this.sm = speed; this.stuckT = this.navT; this.stuckPos = this.pos();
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
    if (this.op === 'move') {
      this.op = 'wait'; const xd = this.want[0] - e.x, zd = this.want[2] - e.z, yd = this.want[1] - e.y; if (xd * xd + yd * yd + zd * zd < f32(2.5000003e-7)) { this.zza = 0; return; }
      const d = clamp(wrap(f32(yawTo(xd, zd) - e.rot)), 90); let r = f32(e.rot + d); if (r < 0) r = f32(r + 360); else if (r > 360) r = f32(r - 360); e.rot = r; // rotlerp
      this.setSpeed(this.wantSpeed * this.m.speed); const y = Math.floor(e.y), s = this.block(0), c = y >= this.env.minY && s ? info(s)?.collision : null, top = c?.length ? Math.max(...c.map(b => b[4])) + .5 : 0, n = nm(s);
      if (yd > f32(.6) && xd * xd + zd * zd < Math.max(1, f32(dims(e)[0] * 2)) || c?.length && e.y < top + y && !/_door$|_fence$/.test(n)) { this.jump = true; this.op = 'jump'; }
    } else if (this.op === 'jump') { this.setSpeed(this.wantSpeed * this.m.speed); if (e.onGround || e.water > 0 || e.lava > 0) this.op = 'wait'; } else this.zza = 0;
  }
  private lookAt(x: number, y: number, z: number, speed = 10) { this.look = [x, y, z]; this.lookT = 2; this.lookSpeed = speed; }
  private turnHead() { // LookControl.tick
    const e = this.e; e.pitch = 0;
    if (this.lookT > 0) { this.lookT--; const x = this.look[0] - e.x, y = this.look[1] - (e.y + this.eye), z = this.look[2] - e.z, h = Math.sqrt(x * x + z * z), eps = f32(1e-5);
      if (Math.abs(z) > eps || Math.abs(x) > eps) e.head = towards(e.head, yawTo(x, z), this.lookSpeed); if (Math.abs(y) > eps || Math.abs(h) > eps) e.pitch = towards(e.pitch, f32(-(atan2(y, h) * DEG)), 40); }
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
