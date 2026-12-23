// Мобы (5е): LivingEntity — ходит (поведение — ai.ts), падает, скользит, плавает, получает урон и толчок, умирает (20 тиков лежит). Нападать — шаг 4.
// Порядок тика — как в игре: baseTick (течение, перезарядка урона, смерть, голос) → aiStep (малая скорость — в ноль, serverAiStep, прыжок,
// travel) → блоки, через которые прошёл → толкает соседей (pushEntities). Размеры, здоровье, звуки — EntityTypes и классы мобов.
import { bubble } from './tnt.ts';
import { Brain, type AiEnv, type Mind } from './ai.ts';
import { PT } from './path.ts';
import { info, FLAG } from '../world/game.ts';
import { fluidOf } from '../world/fluid.ts';
import { msin, mcos } from './xp.ts';
import { box, boxesNear, eachInside, f32, fluidPush, friction, move, nm, onPos, secTouch, type Ent, type Get } from './base.ts';

export type Mob = Ent & { kind: 'mob', type: string, /** поворот тела (yBodyRot), куда идёт (yRot), голова и её наклон (градусы) */ yaw: number, rot: number, head: number, pitch: number, hp: number,
  /** damageCooldownTime, lastHurt, hurtTime, deathTime */ cd: number, last: number, hurt: number, dead: number, fall: number, /** ambientSoundTime */ voice: number, water: number, lava: number, /** воздух под водой */ air: number, /** пройдено (для звука шагов) */ walk: number, /** последним бил игрок */ byPlayer?: boolean };
type Kind = { w: number, h: number, eye: number, hp: number, armor?: number, xp: 'animal' | number, /** громкость голоса */ vol?: number, /** getAmbientSoundInterval */ quiet: number, mute?: boolean, /** FloatGoal */ swims: boolean, noFall?: boolean, /** дышит под водой (нежить) */ gills?: boolean } & Omit<Mind, 'float'>;
const animal = { quiet: 120, xp: 'animal' as const, swims: true, stroll: 1, look: 6, malus: { [PT.NEAR_FIRE]: 16, [PT.FIRE]: -1 } }, monster = { quiet: 80, xp: 5, monster: true, stroll: 1, look: 8 };
export const MOBS: Record<string, Kind> = {
  cow: { ...animal, w: .9, h: 1.4, eye: 1.3, hp: 10, vol: .4, speed: f32(.2), panic: 2 }, pig: { ...animal, w: .9, h: .9, eye: .765, hp: 10, speed: .25, panic: 1.25 }, sheep: { ...animal, w: .9, h: 1.3, eye: 1.235, hp: 8, speed: f32(.23), panic: 1.25, eats: true },
  chicken: { ...animal, w: .4, h: .7, eye: .644, hp: 4, noFall: true, speed: .25, panic: 1.4, malus: { ...animal.malus, [PT.WATER]: 0 } },
  zombie: { ...monster, w: .6, h: 1.95, eye: 1.74, hp: 20, armor: 2, swims: false, gills: true, speed: f32(.23), range: 35, lookFirst: true }, skeleton: { ...monster, w: .6, h: 1.99, eye: 1.74, hp: 20, swims: false, gills: true, speed: .25 },
  creeper: { ...monster, w: .6, h: 1.7, eye: 1.445, hp: 20, swims: true, mute: true, speed: .25, stroll: .8 }, spider: { ...monster, w: 1.4, h: .9, eye: .65, hp: 16, swims: true, speed: f32(.3), stroll: .8 },
};
/** удар: dir — откуда (сущность → бьющий), нет — без толчка */
export type Blow = { dir?: number[], player?: boolean, /** упал — не пугается (PANIC_CAUSES) */ fall?: boolean };
export type MobEnv = AiEnv & {
  random: () => number, list: Ent[], nextId: () => number,
  sound: (e: Mob, ev: string, vol: number, pitch: number) => void,
  /** исчез после смерти (событие 60 — облачка) */ poof: (e: Mob) => void,
  /** опыт за убитого игроком (dropExperience) */ xp: (e: Mob, n: number) => void,
  /** нить и плиты (true — клетка пройдена) */ inside: (x: number, y: number, z: number, s: string, e: Ent, from: number[], to: number[]) => boolean,
  /** вошёл в воду (doWaterSplashEffect) */ splash: (e: Mob, v: number[]) => void, /** шаг по блоку */ step: (e: Mob, s: string) => void,
};
const GRAVITY = .08, D = f32(Math.PI / 180);

export class Mobs {
  env: MobEnv; changed = new Set<Mob>(); gone: number[] = []; private sent = new Map<number, string>(); private brains = new WeakMap<Mob, Brain>(); /** сцена из игры: номера мобов и их зёрна */ replay?: any[][];
  /** ум моба: после загрузки мира — новый */
  brain(e: Mob) { let b = this.brains.get(e); if (!b) { const m = MOBS[e.type]; e.rot ??= e.yaw; e.air ??= 300; e.walk ??= 0; e.step ??= .6; this.brains.set(e, b = new Brain(e, this.env, { ...m, float: m.swims }, f32(m.eye), this.env.random() * 2 ** 48)); } return b; }
  /** в клетке поменялась форма — кто через неё шёл, ищет путь заново */
  blockChanged(x: number, y: number, z: number) { for (const e of this.env.list) if (e.kind === 'mob') this.brains.get(e as Mob)?.blockChanged(x, y, z); }
  constructor(env: MobEnv) { this.env = env; }
  spawn(type: string, x: number, y: number, z: number, yaw = 0) {
    const m = MOBS[type]; if (!m) return null;
    const e: Mob = { id: this.replay?.shift()?.[0] ?? this.env.nextId(), kind: 'mob', step: .6, rot: yaw, air: 300, walk: 0, type, wide: f32(m.w) / 2, tall: f32(m.h), x, y, z, vx: 0, vy: 0, vz: 0, xo: x, yo: y, zo: z, tickCount: 0, removed: false, onGround: false, support: null, path: [],
      yaw, head: yaw, pitch: 0, hp: m.hp, cd: 0, last: 0, hurt: 0, dead: 0, fall: 0, voice: 0, water: 0, lava: 0 };
    this.env.list.push(e); secTouch(e); this.changed.add(e); return e;
  }
  /** SpawnEggItem.useOn: блок без формы — в его клетку, иначе — в соседнюю со стороны нажатия; на верх блока — встать на него (getYOffset) */
  egg(type: string, x: number, y: number, z: number, d: number[]) {
    const own = boxesNear(this.env.get, this.env.minY, [x, y, z, x + 1, y + 1, z + 1], [0, 0, 0]).some(b => b[6] === x && b[7] === y && b[8] === z);
    if (own) { x += d[0]; y += d[1]; z += d[2]; }
    let top = y; const m = MOBS[type]; if (!m) return null;
    if (own && d[1] > 0) { const w = m.w / 2, a = [x + .5 - w, y - 1, z + .5 - w, x + .5 + w, y + 1, z + .5 + w]; top = y - 1; // вниз не больше 2 — с высоты y + 1
      for (const b of boxesNear(this.env.get, this.env.minY, a, [0, 0, 0])) if (b[0] < a[3] && b[3] > a[0] && b[2] < a[5] && b[5] > a[2] && b[4] <= y + 1 + 1e-7 && b[4] > top) top = b[4]; }
    return this.spawn(type, x + .5, top, z + .5, this.env.random() * 360);
  }
  remove(e: Ent) { e.removed = true; const i = this.env.list.indexOf(e); if (i >= 0) this.env.list.splice(i, 1); this.changed.delete(e as Mob); this.sent.delete(e.id); this.gone.push(e.id); }

  /** LivingEntity.isInWall: глаза в глухом блоке */
  private inWall(e: Mob, m: Kind) {
    const w = f32(f32(m.w) * f32(.8)) / 2, y = e.y + f32(m.eye);
    for (let x = Math.floor(e.x - w); x <= Math.floor(e.x + w); x++) for (let z = Math.floor(e.z - w); z <= Math.floor(e.z + w); z++) { const s = this.env.get(x, Math.floor(y), z), i = s ? info(s) : null; if (i && i.flags & FLAG.conductor && i.flags & FLAG.collisionFull) return true; }
    return false;
  }
  /** Entity.updateFluidInteraction: глубина, течение; вошёл — брызги (их случайное — по порядку игры) */
  private fluid(e: Mob, b: Brain) {
    const v = [e.vx, e.vy, e.vz], fl = fluidPush(e, this.env.get); e.water = fl.water; e.lava = fl.lava;
    if (fl.water > 0) { e.fall = 0; if (!b.wet && !b.first) { const r = b.rnd; r.float(); r.float(); for (let i = 0, n = Math.ceil(f32(1 + f32(f32(e.wide! * 2) * 20))) * 5; i < n; i++) r.double(); this.env.splash(e, v); } }
    b.wet = fl.water > 0; return fl;
  }
  tick(e: Mob) {
    const m = MOBS[e.type], b = this.brain(e), r = b.rnd, p = this.env.player(); e.xo = e.x; e.yo = e.y; e.zo = e.z;
    if (!p || (p.x - e.x) ** 2 + (p.y - e.y) ** 2 + (p.z - e.z) ** 2 < 1024) b.noAction = 0; // checkDespawn: дальше 32 блоков от игрока не гуляют; игрока нет (редактор) — гуляют все
    this.fluid(e, b); if (e.lava > 0) { e.fall *= .5; this.hurt(e, 4); } b.first = false; // baseTick; lavaHurt. ponytail: не горит — огонь на мобах позже
    if (e.y < this.env.minY - 64) { this.remove(e); return; }
    if (e.hp > 0) { if (this.inWall(e, m)) this.hurt(e, 1, { fall: true }); const h = e.y + f32(m.eye), s = this.env.get(Math.floor(e.x), Math.floor(h), Math.floor(e.z)) ?? undefined, f = m.gills ? null : fluidOf(s); // тонет: воздуха на 15 секунд, потом 2 урона в секунду
      if (f?.t === 'water' && nm(s) !== 'bubble_column' && h < Math.floor(h) + (f.src ? 1 : f.a / 9)) { if (--e.air <= -20) { e.air = 0; this.hurt(e, 2, { fall: true }); } } else if (e.air < 300) e.air = Math.min(300, e.air + 4); }
    if (e.hurt > 0) e.hurt--; if (e.cd > 0) e.cd--;
    if (e.hp <= 0) { if (++e.dead >= 20) { this.env.poof(e); this.remove(e); return; } }
    else if (r.int(1000) < e.voice++) { e.voice = -m.quiet; if (!m.mute) this.say(e, 'ambient'); }
    if (b.noJump > 0) b.noJump--; // aiStep
    if (Math.abs(e.vx) < .003) e.vx = 0; if (Math.abs(e.vy) < .003) e.vy = 0; if (Math.abs(e.vz) < .003) e.vz = 0;
    b.xxa = f32(b.xxa * f32(.98)); b.zza = f32(b.zza * f32(.98)); // applyInput
    if (e.hp <= 0) { b.jumping = false; b.xxa = b.zza = 0; } else b.step();
    if (b.jumping) { const water = e.water > 0, lava = e.lava > 0, h = lava ? e.lava : e.water, th = f32(m.eye) < .4 ? 0 : .4, wet = water && h > 0;
      if (wet && !(e.onGround && !(h > th)) || lava && !(e.onGround && e.lava <= th)) e.vy += f32(.04); // jumpInLiquid
      else if ((e.onGround || wet && h <= th) && b.noJump === 0) { e.vy = Math.max(f32(f32(.42) * (nm(this.env.get(...onPos(e, f32(.500001), this.env.get))) === 'honey_block' ? .5 : 1)), e.vy); b.noJump = 10; } // jumpFromGround
    } else b.noJump = 0;
    this.travel(e, b, e.water > 0, e.lava > 0);
    this.effects(e); if (e.removed) return;
    if (e.hp > 0) this.pushOthers(e);
    if (e.type === 'chicken' && !e.onGround && e.vy < 0) e.vy *= .6; // Chicken.aiStep
    b.turnBody(); // tickHeadTurn
    if (JSON.stringify(this.pack(e)) !== this.sent.get(e.id)) this.changed.add(e); // стоит — клиенту слать нечего
  }
  /** что видит клиент */
  pack(e: Mob) { return [e.id, e.x, e.y, e.z, e.yaw, e.head, e.pitch, e.type, e.hurt > 0 || e.hp <= 0 ? 1 : 0, e.hp <= 0 ? e.dead + 1 : 0, e.onGround ? 1 : 0, this.brains.get(e)?.eating ?? 0] as [number, number, number, number, number, number, number, string, number, number, number, number]; }
  take() { const set = [...this.changed].map(e => { const p = this.pack(e); this.sent.set(e.id, JSON.stringify(p)); return p; }), gone = this.gone; this.changed.clear(); this.gone = []; return { set, gone }; }

  /** LivingEntity.travel: ввод (zza — вперёд) → скорость; в воздухе — трение блока × 0.91, вниз 0.08, × 0.98; в воде — × 0.8, вниз 0.08 / 16; в лаве — × 0.5, вниз 0.08 / 4 */
  private travel(e: Mob, b: Brain, water: boolean, lava: boolean) {
    const get = this.env.get, falling = e.vy <= 0, y0 = e.y, x0 = e.x, z0 = e.z, deep = water ? e.water : e.lava; let fr = 1;
    if (!water && !lava && e.onGround) { const p = onPos(e, f32(.500001), get); fr = friction(get(p[0], p[1], p[2])); }
    { const sp = water || lava || !e.onGround ? f32(.02) : fr > f32(.6) ? f32(b.speed * f32(f32(.21600002) / f32(f32(fr * fr) * fr))) : b.speed, l = b.xxa * b.xxa + b.zza * b.zza; // moveRelative
      if (l >= 1e-7) { const k = l > 1 ? 1 / Math.sqrt(l) : 1, X = b.xxa * k * sp, Z = b.zza * k * sp, s = msin(f32(e.rot * D)), c = mcos(f32(e.rot * D)); e.vx += X * c - Z * s; e.vz += Z * c + X * s; } }
    e.path = []; move(e, get, this.env.minY, GRAVITY);
    if (!(e.water > 0)) this.fluid(e, b); // checkFallDamage
    if (!(e.water > 0) && e.y < y0) e.fall += y0 - e.y; if (e.onGround) this.land(e);
    this.steps(e, b, f32(Math.hypot(e.x - x0, e.z - z0) * f32(.6)));
    if (water) { const k = f32(.8); e.vx *= k; e.vy *= k; e.vz *= k; e.vy = this.sink(e, falling); this.climbOut(e, y0); }
    else if (lava) { if (deep <= (f32(MOBS[e.type].eye) < .4 ? 0 : .4)) { e.vx *= .5; e.vy *= f32(.8); e.vz *= .5; e.vy = this.sink(e, falling); } else { e.vx *= .5; e.vy *= .5; e.vz *= .5; } e.vy -= GRAVITY / 4; this.climbOut(e, y0); }
    else { const k = f32(fr * f32(.91)); e.vx *= k; e.vy = (e.vy - GRAVITY) * f32(.98); e.vz *= k; }
  }
  /** getFluidFallingAdjustedMovement */
  private sink(e: Mob, falling: boolean) { return falling && Math.abs(e.vy - .005) >= .003 && Math.abs(e.vy - GRAVITY / 16) < .003 ? -.003 : e.vy - GRAVITY / 16; }
  /** jumpOutOfFluid: упёрся в берег, а выше свободно — выпрыгивает */
  private climbOut(e: Mob, y0: number) {
    if (!e.hcol) return; const d = [e.vx, e.vy + f32(.6) - e.y + y0, e.vz], a = box(e).map((v, i) => v + d[i % 3]), get = this.env.get;
    if (boxesNear(get, this.env.minY, a, [0, 0, 0]).some(b => b[0] < a[3] - 1e-7 && b[3] > a[0] + 1e-7 && b[1] < a[4] - 1e-7 && b[4] > a[1] + 1e-7 && b[2] < a[5] - 1e-7 && b[5] > a[2] + 1e-7)) return;
    for (let x = Math.floor(a[0]); x < Math.ceil(a[3]); x++) for (let y = Math.floor(a[1]); y < Math.ceil(a[4]); y++) for (let z = Math.floor(a[2]); z < Math.ceil(a[5]); z++) if (fluidOf(get(x, y, z) ?? undefined)) return;
    e.vy = f32(.3);
  }
  /** applyMovementEmissionAndPlaySound: шаг слышно раз в 1/0.6 блока; плывёт — всплеск (звука нет, но случайное тратится) */
  private steps(e: Mob, b: Brain, d: number) {
    const next = Math.trunc(e.walk) + 1; e.walk = f32(e.walk + d); if (!(e.walk > next)) return; const get = this.env.get, at = get(...onPos(e, f32(1e-5), get)), leg = get(...onPos(e, f32(.2), get));
    if (!at) { e.walk = next; return; } if (e.onGround) { if (leg) this.env.step(e, leg); } else if (e.water > 0) { b.rnd.float(); b.rnd.float(); } else e.walk = next;
  }
  /** causeFallDamage: дальше 3 блоков — по урону за блок; курица — нет. ponytail: сено, слизь и мёд не смягчают — шаг 2 */
  private land(e: Mob) {
    const n = Math.floor(e.fall + 1e-6 - 3); e.fall = 0; if (n <= 0 || MOBS[e.type].noFall || e.hp <= 0) return;
    this.env.sound(e, MOBS[e.type].xp === 5 ? n > 4 ? 'entity.hostile.big_fall' : 'entity.hostile.small_fall' : n > 4 ? 'entity.generic.big_fall' : 'entity.generic.small_fall', 1, 1); this.hurt(e, n, { fall: true });
  }
  private say(e: Mob, what: 'ambient' | 'hurt' | 'death') { const r = this.brain(e).rnd; this.env.sound(e, `entity.${e.type}.${what}`, MOBS[e.type].vol ?? 1, f32(f32(f32(r.float() - r.float()) * f32(.2)) + 1)); }

  /** hurtServer: 10 тиков после удара — только если сильнее прошлого (на разницу); броня; толчок 0.4 от бьющего. Ответ — ранило ли */
  hurt(e: Mob, dmg: number, by: Blow = {}) {
    if (e.hp <= 0 || e.removed) return false; dmg = Math.max(0, dmg); const b = this.brain(e); b.noAction = 0; let full = true, d = dmg;
    if (e.cd > 10) { if (dmg <= e.last) return false; d = dmg - e.last; full = false; } else { e.cd = 20; e.hurt = 10; }
    e.last = dmg; const ar = MOBS[e.type].armor ?? 0; if (ar && (by.dir || by.player)) d *= 1 - Math.min(20, Math.max(ar * .2, ar - d / 2)) / 25; // CombatRules.getDamageAfterAbsorb
    e.hp = f32(e.hp - d); if (by.player) e.byPlayer = true; if (!by.fall) b.scared = this.env.time();
    if (full && by.dir) this.knock(e, f32(.4), by.dir[0], by.dir[1]);
    if (e.hp <= 0) { if (full) this.say(e, 'death'); e.dead = 0; const x = MOBS[e.type].xp; if (e.byPlayer) this.env.xp(e, x === 'animal' ? 1 + Math.floor(this.env.random() * 3) : x); } else if (full) { e.voice = -MOBS[e.type].quiet; this.say(e, 'hurt'); }
    this.changed.add(e); return true;
  }
  /** LivingEntity.knockback: (x, z) — откуда ударили */
  knock(e: Mob, power: number, x: number, z: number) {
    while (x * x + z * z < f32(1e-5)) { x = (Math.random() - Math.random()) * .01; z = (Math.random() - Math.random()) * .01; } const l = Math.hypot(x, z);
    e.vx = e.vx / 2 - x / l * power; e.vz = e.vz / 2 - z / l * power; if (e.onGround) e.vy = Math.min(.4, e.vy / 2 + power);
  }
  /** pushEntities → Entity.push: живые расталкивают друг друга (0.05); игрок — тоже */
  private pushOthers(e: Mob) {
    const a = box(e), hit = (o: Ent) => { const b = box(o); return a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2]; }, p = this.env.player();
    for (const o of p ? [...this.env.list, p] : this.env.list) {
      if (o === e || o.removed || o.kind !== 'mob' && o.kind !== 'player' || o.kind === 'mob' && (o as Mob).hp <= 0 || !hit(o)) continue;
      let xa = o.x - e.x, za = o.z - e.z, dd = Math.max(Math.abs(xa), Math.abs(za)); if (dd < f32(.01)) continue;
      dd = Math.sqrt(dd); xa /= dd; za /= dd; const k = Math.min(1, 1 / dd) * f32(.05); xa *= k; za *= k;
      e.vx -= xa; e.vz -= za; if (o.kind === 'mob') { o.vx += xa; o.vz += za; } else { e.vx -= xa; e.vz -= za; } // игрок толкает сам в свой тик (второй раз); его самого мобы пока не двигают
    }
  }
  /** applyEffectsFromBlocks: паутина, рыхлый снег, пузырьки, кактус, плиты и нить */
  private effects(e: Mob) {
    if (!e.path.length) e.path = [[e.xo, e.yo, e.zo, e.x, e.y, e.z]];
    eachInside(e, e.path, (x, y, z, _it, precise, from, to) => {
      const s = this.env.get(x, y, z); if (!s) return false; const n = nm(s);
      if (n === 'cobweb') { e.stuck = [.25, .05, .25]; e.fall = 0; } else if (n === 'powder_snow') e.stuck = [f32(.9), 1.5, f32(.9)];
      else if (n === 'bubble_column') { if (precise) bubble(e, s, this.env.get, x, y, z); } else if (n === 'cactus') this.hurt(e, 1);
      else return this.env.inside(x, y, z, s, e, from, to);
      return true;
    });
    e.path = [];
  }
}
