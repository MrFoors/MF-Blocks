// Мобы (5е): LivingEntity — живёт, получает урон и толчок, умирает (20 тиков лежит), растёт, размножается. Что умеет вид — в его файле (animal/, monster/).
// Порядок тика — как в игре: baseTick (течение, перезарядка урона, смерть, голос) → aiStep (малая скорость — в ноль, ум, прыжок, travel) → блоки,
// через которые прошёл → толкает соседей (pushEntities). Размеры, здоровье, звуки — EntityTypes и классы мобов.
import type { Facts } from '../player/feats.ts';
import { whoOf } from './mob.ts';
import { customOf } from '../world/pages.ts';
import { reachOf, setWidth, stays, type Pack } from './natural.ts';
import { KIN, MOB_LOOT } from '../world/gen/items.ts';
import { lone } from './animal/fish.ts';
import { HOSTILE } from './spawnRules.ts';
import { beats, Effects } from '../player/effects.ts';
import { RAIDER } from './raid.ts';
import { enlist } from './ai/goal/raid.ts';
import { INSTANT } from '../world/potion.ts';
import type { Spot } from './spawnRules.ts';
import { hiveTime, unburnt } from '../world/day.ts';
import { hitch, tug, untie } from './leash.ts';
import { GameRandom } from '../random.ts';
import { dismountAt, mad } from './animal/horse.ts';
import { Brain, JUMP, LOOK, MOVE } from './ai/brain.ts';
import { mcos, msin } from '../mth.ts';
import { MobBody } from './body.ts';
import { setSize } from './monster/cubemob.ts';
import { yields } from '../world/blocks.ts';
import { sturdyTop } from '../world/shapes.ts';
import { turn } from './monster/zombie.ts';
import { wrap } from './ai/angles.ts';
import { Places } from './ai/poi.ts';
import { MOBS, bodyOf, eyeH } from './kinds.ts';
import { griefs, spills, UNDEAD, tone } from './mob.ts';
import { survives } from '../world/support.ts';
import { BONES, DRESSED, outfit, spoils, wants, mettle } from './equip.ts';
import { armorOf, hurt as wear } from '../player/gear.ts';
import { warded } from '../player/charms.ts';
import type { Item } from './items.ts';
import type { AiEnv, Blow, Feud, Mob, MobEnv, MobView, Used } from './mob.ts';
import { eggKin } from './animal/chicken.ts';
import { ABYSS, box, boxesNear, f32, freePosition, nm, onPos, secTouch, type Ent } from './base.ts';

export * from './mob.ts';
export { MOBS, bodyOf };
/** furnace_smelt: умер горящим — мясо жареное */
const COOKED: Record<string, string> = { beef: 'cooked_beef', porkchop: 'cooked_porkchop', mutton: 'cooked_mutton', chicken: 'cooked_chicken', rabbit: 'cooked_rabbit', cod: 'cooked_cod', salmon: 'cooked_salmon', potato: 'baked_potato' };

/** с кого слезают под водой (DISMOUNTS_UNDERWATER) */ const SHAKES = /^(camel|chicken|donkey|happy_ghast|horse|llama|mule|pig|ravager|spider|strider|trader_llama|zombie_horse)$/;
const BOW = { id: 'minecraft:bow', count: 1 }; /** в стае все одного окраса */ const KIND = /^(horse|llama|rabbit|wolf|fox|tropical_fish)$/, /** как часто в стае детёныш (обычно — один из двадцати) */ KIDS: Record<string, number> = { ocelot: 1, polar_bear: 1, rabbit: 1, donkey: .2, mule: .2, panda: .2, dolphin: .1, strider: .5 };
setWidth(t => f32(MOBS[t]?.w ?? 0));
/** чего у моба пока нет, но бывает почти у всех: так поля у всех мобов лежат одинаково, и браузер читает их в разы быстрее, чем у объектов каждый своей формы */
export const BLANK: Partial<Mob> = { eaten: undefined, next: undefined, fire: undefined, fx: undefined, tool: undefined, worn: undefined, sure: undefined, picks: undefined, rams: undefined, calls: undefined, stout: undefined, keen: undefined, leash: undefined, tame: undefined, sit: undefined, bed: undefined, aboard: undefined, crew: undefined, rider: undefined, stuck: undefined, hull: undefined, mem: undefined, went: undefined, hcol: undefined, ledge: undefined, sec: undefined, secSeq: undefined, secN: undefined, slot: undefined, fuse: undefined, life: undefined, size: undefined, full: undefined, speed: undefined, leap: undefined, drag: undefined, bounce: undefined, slip: undefined, keep: undefined, name: undefined, byPlayer: undefined, pose: undefined, jockey: undefined, shy: undefined, grip: undefined, sunk: undefined, carry: undefined, frost: undefined, chill: undefined, snowed: undefined, wasSnowed: undefined };
/** потомки Zombie */ const HORDE = /^(zombie|husk|zombie_villager|drowned|zombified_piglin)$/;
export class Mobs extends MobBody {
  /** лодки: в них упираются все */ fleet = new Set<Mob>();
  gone: number[] = []; /** сцена из игры: номера мобов и их зёрна; сколько лишней шерсти выпало */ replay?: any[][]; counts?: number[];
  /** кто последним ранил игрока, кого последним ударил игрок */ struck: Feud = null; private hit: Feud = null;
  /** места деревни; время суток сцены (нет — часы мира) */ places: Places; clock?: number; private luck = new GameRandom(BigInt(Math.floor(Math.random() * 2 ** 48)));
  private sent = new Map<number, MobView>(); private brains = new WeakMap<Mob, Brain>(); private ai: AiEnv;

  constructor(env: MobEnv) {
    super(); this.env = env; const { list } = env; this.places = new Places(env.world, list);
    this.ai = {
      ...env, get minY() { return env.minY; }, places: this.places, luck: this.luck, mind: e => this.brain(e), say: (e, ev) => env.sound(e, ev, 1, this.pitch(e)), murmur: e => this.say(e, 'ambient'), taped: () => !!this.replay, clock: () => this.clock ?? env.day(),
      dusk: () => this.dusk(),
      living: (e, r) => { const l: Ent[] = this.ai.kin(e, r, r, /./).filter(o => o !== e && o.hp > 0 && !MOBS[o.type].thing), p = this.ghost && !this.watched ? null : env.player(), a = box(e); return p && Math.max(a[0] - p.x, p.x - a[3], a[2] - p.z, p.z - a[5]) < r + .3 && p.y < a[4] + r && p.y + (p.tall ?? 1.8) > a[1] - r ? [...l, p] : l; },
      shift: e => this.shift(e, this.brain(e)), throwAt: (e, t) => MOBS[e.type].throws?.(this, e, t, this.brain(e)), eyeOf: eyeH, panics: e => this.brain(e).panicking, birth: (a, b) => this.birth(a, b), heir: (a, b) => { const t = this.traits(a, b); this.setAge(a, 6000); this.setAge(b, 6000); return this.child(a, t); }, summon: (type, x, y, z, yaw) => this.summon(type, x, y, z, yaw), born: (type, x, y, z) => this.born(type, x, y, z), convert: (e, type) => { turn(this, e, type); }, shells: this.shells, dye: (e, color) => { e.color = color; this.changed.add(e); }, ageUp: (e, sec) => this.ageUp(e, sec, false), warp: (e, x, y, z) => this.warp(e, x, y, z), remove: e => this.remove(e), buck: e => { this.unride(e); mad(this, e, this.brain(e)); },
      find: id => (list.find(o => o.id === id && o.kind === 'mob' && !o.removed && (o as Mob).hp > 0) as Mob | undefined) ?? null,
      alert: (e, foe, range, grown) => { for (const o of this.ai.kin(e, range, 10, e.type === 'zombie' ? /^(zombie|husk|zombie_villager|drowned)$/ : undefined)) { // ищет по классу: у зомби — и наследников
        const b = this.brain(o); if (o !== e && (MOBS[o.type].heeds?.(o) ?? true) && !(grown && o.age < 0) && b.foe === null && !o.tame === !e.tame && !(o.tame && foe === -1)) b.foe = foe; } },
      feud: () => { if (this.struck && env.time() - this.struck.at > 100) this.struck = null; return { by: this.struck, hit: this.hit }; },
      kin: (e, w, h, type) => {
        const a = box(e), x0 = a[0] - w, x1 = a[3] + w, y0 = a[1] - h, y1 = a[4] + h, z0 = a[2] - w, z1 = a[5] + w, near = this.close(e.x, e.z, w + (a[3] - a[0]) / 2 + 2.5 + (e.hull ? 2 : 0)), out: Mob[] = [];
        for (const o of near) { if (o.removed || (type ? !type.test(o.type) : o.type !== e.type)) continue; if (o.hull) { const b = box(o); if (b[0] < x1 && b[3] > x0 && b[1] < y1 && b[4] > y0 && b[2] < z1 && b[5] > z0) out.push(o); continue; }
          const q = o.wide!; if (o.x - q < x1 && o.x + q > x0 && o.y < y1 && o.y + o.tall! > y0 && o.z - q < z1 && o.z + q > z0) out.push(o); } return out;
      },
    };
  }
  kind(e: Mob) { return MOBS[e.type]; }
  /** BEES_STAY_IN_HIVE: с заката до рассвета и в дождь */
  dusk() { return hiveTime(this.ai.clock()) || this.env.rain(); }
  /** ум моба: после загрузки мира — новый */
  brain(e: Mob) {
    let b = this.brains.get(e); if (b) return b; const m = MOBS[e.type];
    e.rot ??= e.yaw; e.air ??= 300; e.walk ??= 0; e.step ??= m.step ?? .6; e.age ??= 0; e.love ??= 0; e.extra ??= 0; e.glint ??= 0; e.shorn ??= false; e.color ??= 'white'; // сохранено старой версией
    if (m.solid) this.shells.add(e); this.brains.set(e, b = new Brain(e, this.ai, m, this.env.random() * 2 ** 48)); e.egg ??= b.rnd.int(6000) + 6000; return b;
  }
  /** в клетке поменялась форма — кто через неё шёл, ищет путь заново */
  blockChanged(x: number, y: number, z: number) { for (const e of this.env.list) if (e.kind === 'mob') this.brains.get(e as Mob)?.blockChanged(x, y, z); }

  // ─── появление ───
  spawn(type: string, x: number, y: number, z: number, yaw = 0) {
    const m = MOBS[type]; if (!m) return null;
    const e: Mob = { ...BLANK, patrol: undefined, raid: undefined, lent: undefined,
      id: this.replay?.shift()?.[0] ?? this.env.nextId(), kind: 'mob', type, hp: m.hp, step: m.step ?? .6, wide: f32(m.w) / 2, tall: f32(m.h), x, y, z, vx: 0, vy: 0, vz: 0, xo: x, yo: y, zo: z, yaw, rot: yaw, head: yaw, pitch: 0,
      tickCount: 0, removed: false, onGround: false, support: null, path: [], age: 0, love: 0, extra: 0, glint: 0, shorn: false, color: 'white', egg: this.replay ? 1e6 : 6000 + Math.floor(this.env.random() * 6000),
      air: m.lungs ?? 300, walk: 0, cd: 0, last: 0, hurt: 0, dead: 0, fall: 0, voice: 0, water: 0, lava: 0,
    };
    this.env.list.push(e); secTouch(e); this.changed.add(e); return e;
  }
  /** появился сам (детёныш, чешуйница из блока): голова — случайно (yHeadRot = random · 2π) */
  born(type: string, x: number, y: number, z: number) {
    const head = +(String(this.replay?.[0]?.[8]).split(':')[3] ?? NaN), c = this.spawn(type, x, y, z, 0)!;
    c.head = f32(head >= 0 ? head : Math.random() * Math.PI * 2); if (this.replay) this.brain(c).rnd.seed(0n); return c;
  }
  /** SpawnUtil.trySpawnMob: появился повёрнутым */
  appear(type: string, x: number, y: number, z: number, yaw: number, mem?: Mob['mem']) { const c = this.spawn(type, x, y, z, yaw)!; if (mem) c.mem = mem; if (this.replay) this.brain(c).rnd.seed(0n); return c; }
  /** из рассадника: тело и голова прямо, смотрит на yaw; plain — без своих тегов, вид — случайный (finalizeSpawn) */
  hatch(type: string, at: number[], yaw: number, plain: boolean, pack?: Pack) { const e = this.spawn(type, at[0], at[1], at[2], 0)!; e.rot = yaw; if (this.replay) this.brain(e).rnd.seed(0n); if (plain) { MOBS[type].hatch?.(this, e, Math.floor(at[0]), Math.floor(at[1]), Math.floor(at[2])); if (DRESSED.test(type)) this.equip(e, pack); this.temper(e); this.saddle(e, type); } return e; }
  /** появился с седоком (finalizeSpawn, причина JOCKEY): скелет на пауке, зомбифицированный пиглин или детёныш на страйдере. ponytail: кадавр на верблюде и утопленник на наутилусе — нет */
  private saddle(e: Mob, type: string) {
    const R = this.env.random, at = [e.x, e.y, e.z], up = (t: string) => { const o = this.hatch(t, at, e.rot, true); if (o.aboard === undefined && !o.crew) this.mount(o, e); return o; };
    if (type === 'spider') { if (R() * 100 < 1) up('skeleton'); } else if (type === 'strider' && e.age >= 0 && !this.pups) { if (R() * 30 < 1 && this.env.diff() > 0) { up('zombified_piglin'); e.saddle = true; } else if (R() * 10 < 1) { this.pups = true; try { this.setAge(up('strider'), -24000); } finally { this.pups = false; } } }
  }
  private pups = false;
  /** finalizeSpawn: броня, оружие, детёныш; в стае зомби маленькие — все или никто */
  equip(e: Mob, pack?: Pack) {
    const R = this.env.random, r = { float: R, double: R, int: (n: number) => Math.floor(R() * n) }, q = outfit(e.type, r, this.env.harsh(), this.env.diff() === 3, { tool: e.carry ? { id: 'minecraft:' + e.carry, count: 1 } : undefined, gang: pack && (pack.gang ??= {}), wild: !!pack });
    if (q.baby) { this.setAge(e, -1); const near = R() < .05 && this.env.list.find(o => (o as Mob).type === 'chicken' && !(o as Mob).crew?.length && !(o as Mob).rider && Math.abs(o.x - e.x) < 5.4 && Math.abs(o.y - e.y) < 3.9 && Math.abs(o.z - e.z) < 5.4) as Mob | undefined, hen = near || (q.ride === 'chicken' ? this.hatch('chicken', [e.x, e.y, e.z], e.rot, true) : null); if (hen) { hen.jockey = true; this.mount(e, hen); } } /* на курице — на той, что рядом, или на своей */ if (e.type === 'piglin' && e.age < 0) return; if (q.worn) e.worn = q.worn; if (q.tool && !e.carry && (q.tool.components || !BONES.test(e.type))) e.tool = q.tool; /* простой лук у скелета и так */ if (q.picks) e.picks = true; if (q.rams) this.ram(e); this.changed.add(e);
  }
  /** setCanBreakDoors: закрытая дверь ему больше не помеха */
  ram(e: Mob) { e.rams = true; this.brain(e).doors = true; }
  /** Zombie.handleAttributes; stays — превратился, а не появился: здоровье прежнее. В записях игры эти прибавки сняты */
  temper(e: Mob, stays = false) {
    if (this.replay || !HORDE.test(e.type)) return; const R = this.env.random, { rams, ...q } = mettle(e.type, { float: R, double: R, int: n => Math.floor(R() * n) }, this.env.harsh());
    Object.assign(e, q); if (q.full && !stays) e.hp = q.full; if (rams && e.type !== 'drowned') this.ram(e);
  }
  /** Zombie.hurtServer: на сложной раненый зомби иногда зовёт ещё одного — тот появляется в 7–40 блоках и идёт на обидчика; каждый раз шанс обоих меньше */
  private rally(e: Mob, by: Blow) {
    const b = this.brain(e), r = b.rnd, foe = b.foe ?? by.by ?? (by.player ? -1 : null); if (foe === null || this.env.diff() !== 3 || !(r.float() < (e.calls ?? 0))) return;
    const [x, y, z] = b.cell(), off = () => (7 + r.int(34)) * (r.int(3) - 1);
    for (let i = 0; i < 50; i++) {
      const X = x + off(), Y = y + off(), Z = z + off(); if (!this.env.muster(e.type, X, Y, Z)) continue;
      const c = this.born(e.type, X, Y, Z); c.rot = c.head; if (!this.replay) { MOBS[c.type].hatch?.(this, c, X, Y, Z); if (DRESSED.test(c.type)) this.equip(c); this.temper(c); } this.brain(c).foe = foe;
      e.calls = (e.calls ?? 0) - .05; c.calls = (c.calls ?? 0) - .05; this.changed.add(c); return;
    }
  }
  /** появился сам: в стае — того же вида, что первый; детёныши (AgeableMobGroupData) — с их частотой; true — рыба-одиночка, стаи не будет */
  join(type: string, at: number[], yaw: number, pack: Pack) {
    const e = this.hatch(type, at, yaw, true, pack), a = pack.first as Mob | undefined, R = this.env.random; if (type === 'witch') e.loner = true; if (!a) pack.first = e; else if (KIND.test(type)) e.skin = a.skin;
    if (type === 'fox' || type === 'axolotl' ? pack.n >= 2 : pack.n > 0 && MOBS[type].baby && (KIN[type] !== 'monster' || type === 'ocelot') && !/^(wolf|parrot)$/.test(type) && R() <= (KIDS[type] ?? .05)) this.setAge(e, MOBS[type].youth ?? -24000);
    return type === 'tropical_fish' && !a && lone(e.skin);
  }
  /** клетка для правил появления */
  spot([x, y, z]: number[]): Spot { const { get, light, lit, world } = this.env, block = lit(x, y, z, false), all = lit(x, y, z, true); return { at: (a, b, c) => get(x + a, y + b, z + c) ?? undefined, block, sky: all > block ? all : 0, raw: light(x, y, z), diff: this.env.diff(), biome: this.env.biome(x, y, z), get top() { return world?.maxY() ?? 0; }, y, hell: this.env.hell?.(), end: this.env.end?.() }; }
  poof(e: Mob) { this.env.poof(e); }
  private summon(type: string, x: number, y: number, z: number, yaw: number) { this.appear(type, x, y, z, yaw); }
  /** SpawnEggItem.useOn: блок без формы — в его клетку, иначе — в соседнюю со стороны нажатия; на верх блока — встать на него (getYOffset) */
  egg(type: string, x: number, y: number, z: number, d: number[], /** раздатчик: в эту клетку, на то, что в ней лежит (EntityType.getYOffset); 'up' — ровно в клетку */ cell?: 'down' | 'up') {
    const { get, minY } = this.env, m = MOBS[type]; if (!m) return null;
    if (cell) { const w = m.w / 2; let top = y; if (cell === 'down') for (const b of boxesNear(get, minY, [x, y, z, x + 1, y + 1, z + 1], [0, 0, 0])) if (b[0] < x + .5 + w && b[3] > x + .5 - w && b[2] < z + .5 + w && b[5] > z + .5 - w && b[1] < y + 1 && b[4] > top) top = Math.min(b[4], y + 1);
      const rec = +String(this.replay?.[0]?.[8]).split(':')[1], e = this.spawn(type, x + .5, top, z + .5, rec >= -360 ? rec : f32(this.env.random() * 360))!; if (this.replay) this.brain(e).rnd.seed(0n); m.hatch?.(this, e, x, y, z); if (!m.mute) this.say(e, 'ambient'); return e; }
    const own = boxesNear(get, minY, [x, y, z, x + 1, y + 1, z + 1], [0, 0, 0]).some(b => b[6] === x && b[7] === y && b[8] === z); if (own) { x += d[0]; y += d[1]; z += d[2]; }
    let top = y; if (own && d[1] > 0) { const w = m.w / 2, a = [x + .5 - w, y - 1, z + .5 - w, x + .5 + w, y + 1, z + .5 + w]; top = y - 1; // вниз не больше 2 — с высоты y + 1
      for (const b of boxesNear(get, minY, a, [0, 0, 0])) if (b[0] < a[3] && b[3] > a[0] && b[2] < a[5] && b[5] > a[2] && b[4] <= y + 1 + 1e-7 && b[4] > top) top = b[4]; }
    const e = this.spawn(type, x + .5, top, z + .5, this.env.random() * 360)!; m.hatch?.(this, e, x, y, z); if (!m.mute) this.say(e, 'ambient'); return e; // EntityType.spawn: подаёт голос
  }
  remove(e: Ent) { if ((e as Mob).crew?.length && !MOBS[(e as Mob).type].boat) for (const o of this.env.list.filter(o => (o as Mob).aboard === e.id)) this.getDown(o as Mob, e as Mob, true); if ((e as Mob).rider) { (e as Mob).rider = undefined; this.env.unride([e.x, e.y + (MOBS[(e as Mob).type].thing ? 0 : 1), e.z]); } const m = MOBS[(e as Mob).type]; if (m?.gone && !e.removed) m.gone(this, e as Mob, this.brain(e as Mob)); e.removed = true; this.shells.delete(e as Mob); const i = this.env.list.indexOf(e); if (i >= 0) this.env.list.splice(i, 1); this.changed.delete(e as Mob); this.sent.delete(e.id); this.gone.push(e.id); }

  /** слетел с плеча — снова в мире; ум заново */
  back(e: Mob) { this.brains.delete(e); this.gone = this.gone.filter(i => i !== e.id); this.env.list.push(e); secTouch(e); this.changed.add(e); }

  // ─── возраст и детёныши ───
  /** setAge: стал взрослым или детёнышем — другой размер */
  setAge(e: Mob, age: number) { const was = e.age < 0; e.age = age; if (was !== age < 0) { const b = bodyOf(e.type, age < 0), [w, h] = MOBS[e.type].posed?.(e) ?? [b.w, b.h]; e.wide = f32(w) / 2; e.tall = f32(h); this.changed.add(e); if (was) MOBS[e.type].grew?.(this, e); } }
  /** AgeableMob.ageUp: на сколько секунд подрос; от еды (fed) — ещё и добавка к отдыху, блёстки */
  ageUp(e: Mob, sec: number, fed: boolean) { const n = Math.min(0, e.age + sec * 20), d = n - e.age; this.setAge(e, n); if (fed) { e.extra += d; if (!e.glint) e.glint = 40; } if (e.age === 0) this.setAge(e, e.extra); }
  /** цыплёнок из разбитого яйца (ThrownEgg.onHit): растёт из точки туда, где есть место; тесно — false */
  chick(egg: string, x: number, y: number, z: number, yaw: number) {
    const { get, minY } = this.env, b = bodyOf('chicken', true), W = f32(b.w), H = f32(b.h), p = freePosition(get, minY, [x, y, z], [W + 1e-6, H + 1e-6], [W, H]), q = p ? [p[0], p[1] - H / 2, p[2]] : freePosition(get, minY, [x, y, z], [W + 1e-6, 1e-6], [W, 0]); if (!q) return false;
    if (!p) q[1] += 1e-6; const c = this.born('chicken', q[0], q[1], q[2]); c.rot = f32(yaw); c.skin = eggKin(egg); this.setAge(c, -24000); return true;
  }
  /** каким будет детёныш; у обычных — вид (тёплый, холодный) от одного из родителей */
  private traits(a: Mob, b: Mob) { const r = this.brain(a).rnd, m = MOBS[a.type]; if (m.child) return m.child(this, a, b, r); r.int(2); return {}; }
  private child(a: Mob, traits: Partial<Mob>) { const c = this.born(traits.type ?? a.type, a.x, a.y, a.z); Object.assign(c, traits); this.setAge(c, MOBS[c.type].youth ?? -24000); return c; }
  /** Animal.spawnChildFromBreeding: опыт — раньше детёныша */
  private birth(a: Mob, b: Mob) {
    const own = MOBS[a.type].bears, traits = own ? {} : this.traits(a, b); this.setAge(a, 6000); this.setAge(b, 6000); a.love = b.love = 0; this.env.hearts(a, 7); { const n = this.brain(a).rnd.int(7) + 1; if (spills(this.env)) this.env.xp(a, n, true); } const kid = own ? void own(this, a, this.brain(a)) : this.child(a, traits); this.bred(a, b, kid ?? undefined);
  }
  /** bred_animals: икра и яйца — без детёныша */
  bred(a: Mob, b: Mob, kid?: Mob) { this.env.feat?.('bred_animals', { entity: whoOf(kid ?? a), parent: whoOf(a), partner: whoOf(b) }); }
  /** AgeableMob.aiStep, Animal.aiStep: возраст, любовь, сердечки */
  private grow(e: Mob, r: GameRandom) {
    const spot = () => { r.double(); r.double(); r.double(); }; // getRandomX, getRandomY, getRandomZ
    if (e.glint > 0) { if (e.glint % 4 === 0) { spot(); this.env.hearts(e, 1, true); } e.glint--; }
    if (e.hp > 0) { if (e.age < 0) this.setAge(e, e.age + 1); else if (e.age > 0) this.setAge(e, e.age - 1); }
    if (e.age !== 0) e.love = 0; if (e.love > 0 && --e.love % 10 === 0) { r.gauss(); r.gauss(); r.gauss(); spot(); this.env.hearts(e, 1); }
  }
  /** нажали предметом (Mob.interact, mobInteract): что вышло — ответ клиенту, он тратит предмет; null — ничего */
  use(e: Mob, item: string, it?: Item): Used | null { const was = e.tame, out = this.press(e, item, it); if (e.tame && !was) this.env.feat?.('tame_animal', { entity: whoOf(e) }); return out; }
  private press(e: Mob, item: string, it?: Item): Used | null {
    if (e.hp <= 0 || e.removed) return null; const m = MOBS[e.type], baby = e.age < 0; this.changed.add(e); if (m.thing) return m.use?.(this, e, item, this.brain(e), it) ?? null;
    if (item === e.type + '_spawn_egg') { if (!m.baby) return null; this.child(e, this.traits(e, e)); return 'egg'; }
    const tied = hitch(this, e, item); if (tied) return tied; if (item === 'name_tag') { const n = customOf(it); if (!n) return null; e.name = n; return 'named'; } // NameTagItem.interactLivingEntity
    const own = m.use?.(this, e, item, this.brain(e), it); if (own === 'fish' && e.leash) untie(this, e, true); if (own !== undefined) return own;
    if (!m.food?.test(item) || item === 'carrot_on_a_stick') return null; // Animal.mobInteract: корм
    if (e.age === 0 && e.love <= 0) { e.love = 600; this.env.hearts(e, 7); } else if (baby) this.ageUp(e, Math.trunc(f32(Math.trunc(-e.age / 20) * f32(.1))), true); else return null;
    m.ate?.(this, e); return 'fed';
  }

  /** нотный блок, проигрыватель: кто слушает (GameEvent) */
  tune(x: number, y: number, z: number, on: boolean) { for (const e of this.env.list as Mob[]) if (e.kind === 'mob' && !e.removed) MOBS[e.type].tune?.(e, this.brain(e), [x, y, z], on); }

  /** слез или сбросили (dismountVehicle) */
  unride(e: Mob) { if (!e.rider) return; const at = MOBS[e.type].exit?.(this, e) ?? dismountAt(e, this.env); e.rider = undefined; this.changed.add(e); this.env.unride(at); }
  protected tread(e: Mob, b: Brain, s: string) { const t = MOBS[e.type].tread; if (t) t(this, e, b, s); else this.env.step(e, s); }
  protected bump(e: Mob, o: Mob) { MOBS[e.type].bumps?.(this, e, o, this.brain(e)); }
  protected fell(e: Mob) { MOBS[e.type].fell?.(e, this); }

  /** сам не пропадёт: с именем, на поводке, из ведра или постройки, под седоком, с вещью (isPersistenceRequired, requiresCustomPersistence) */
  private keeps(e: Mob) { return !!(e.keep || e.name || e.leash || e.rider || e.aboard !== undefined || e.grip || e.tame || e.raid || e.type === 'enderman' && e.carry) || /^(ender_dragon|wither|elder_guardian|end_crystal|cushion)$/.test(e.type); }
  /** Mob.checkDespawn: дальше 128 блоков (мелкая рыба — 64) — сразу, дальше 32 и полминуты без дела — случайно; в мирной сложности монстров нет */
  private fade(e: Mob, b: Brain, p: Ent | null) {
    if (HOSTILE.test(e.type) && this.env.diff() === 0) { this.remove(e); return true; } if (!p || this.keeps(e) || MOBS[e.type].thing) return false;
    const d = (p.x - e.x) ** 2 + (p.y - e.y) ** 2 + (p.z - e.z) ** 2; if (e.patrol?.on && d <= 16384) return false; const r = reachOf(e.type), goes = () => /^(cat|ocelot)$/.test(e.type) ? e.tickCount > 2400 : e.type === 'zombie_villager' ? !e.vil?.xp : e.jockey || !stays(e.type);
    if (d > r * r && goes() || b.noAction > 600 && b.rnd.int(800) === 0 && d > 1024 && goes()) { this.remove(e); return true; } return false;
  }
  // ─── моб верхом на мобе ───
  /** startRiding: первый седок правит (getControllingPassenger) */
  mount(e: Mob, v: Mob) { e.aboard = v.id; (v.crew ??= []).push(e.id); this.brain(v).driven = true; this.seat(e, v); this.changed.add(e); }
  /** positionRider: место седла повёрнуто вместе с тем, кто везёт */
  private seat(e: Mob, v: Mob) {
    const m = MOBS[v.type], [up, back] = v.type === 'chicken' ? [f32(.7), f32(-.1)] : [f32(m.carries ?? m.seat ?? v.tall!), v.type === 'ravager' ? -.0625 : 0], a = f32(f32(-v.rot) * f32(Math.PI / 180)); const z = back * mcos(a), x = back * msin(a);
    e.x = v.x + x; e.y = v.y + up - (e.age < 0 ? .1875 : f32(MOBS[e.type].perch ?? .7)); e.z = v.z + z; secTouch(e);
    if (v.type === 'chicken' || BONES.test(e.type)) e.yaw = v.yaw;
  }
  /** тик седоков — сразу после того, на ком сидят (ServerLevel.tickPassenger, rideTick) */
  ride(v: Mob, each: (e: Mob) => void) {
    const riders = this.env.list.filter(o => !o.removed && (o as Mob).aboard === v.id) as Mob[]; v.crew = riders.map(o => o.id); const vb = this.brain(v); vb.driven = riders.length > 0; if (!riders.length) { v.crew = undefined; return; }
    riders.forEach((e, i) => { this.brain(e).steed = i ? null : vb; e.vx = e.vy = e.vz = 0; each(e); if (!e.removed && e.aboard === v.id && !v.removed) this.seat(e, v); e.fall = 0; if (!e.removed) this.sync(e); });
  }
  /** stopRiding: слез; того уже нет — остаётся, где сидел, если там свободно */
  getDown(e: Mob, v: Mob, gone = false) {
    e.aboard = undefined; e.shy = 60; this.brain(e).steed = null; v.crew = v.crew?.filter(i => i !== e.id); if (!v.crew?.length) { v.crew = undefined; this.brain(v).driven = false; } let at = [v.x, v.y + v.tall!, v.z];
    if (gone) { const y = Math.max(e.y, v.y), w = f32(e.wide! * 2), h = e.tall!, c = freePosition(this.env.get, this.env.minY, [e.x, y + h / 2, e.z], [w, h], [w, h]); at = c ? [c[0], c[1] - h / 2, c[2]] : [e.x, y, e.z]; }
    e.x = at[0]; e.y = at[1]; e.z = at[2]; secTouch(e); this.changed.add(e);
  }
  /** замер за дальностью симуляции: только исчезает, если совсем далеко (checkDespawn идёт и там) */
  idle(e: Mob) { this.fade(e, this.brain(e), this.env.player()); }
  // ─── тик ───
  tick(e: Mob) {
    const m = MOBS[e.type], b = this.brain(e), r = b.rnd, p = this.env.player(); e.xo = e.x; e.yo = e.y; e.zo = e.z; if (m.worm) e.yaw = e.rot;
    if (m.begin?.(this, e, b)) return;
    if (this.env.fades?.() && this.fade(e, b, p)) return;
    if (!p && !this.replay || p && (p.x - e.x) ** 2 + (p.y - e.y) ** 2 + (p.z - e.z) ** 2 < 1024) b.noAction = 0; // checkDespawn: дальше 32 блоков от игрока не гуляют; игрока нет (редактор; в записи игры — нет) — гуляют все
    if (b.sprint && !(e.water > 0) && !(e.lava > 0) && e.hp > 0 && this.env.get(...onPos(e, f32(.2), this.env.get))) { r.double(); r.double(); } // spawnSprintParticle. ponytail: крошек пока не видно
    // baseTick: огонь — урон раз в секунду, лава, пустота, удушье
    this.fluid(e, b); if (this.rained(e)) e.fire = 0; if (e.fire! > 0) { if (e.fire! % 20 === 0 && !(e.lava > 0) && !e.fx?.has('fire_resistance')) this.hurt(e, 1, { fire: 'on' }); e.fire!--; }
    if (m.boat) { /* лава — после движения (vehicle/boat.ts) */ } else if (m.fireproof) { e.fire = 0; if (e.lava > 0) e.fall *= .5; } else if (e.lava > 0) { e.fall *= .5; if (!e.fx?.has('fire_resistance')) this.hurt(e, 4); e.fire = Math.max(e.fire ?? 0, 300); } b.first = false;
    if (e.y < this.env.minY - ABYSS) { if (m.thing) { this.remove(e); return; } this.harm(e, 4, { fall: true, abyss: true }); } if (e.leash) tug(this, e, b);
    if (m.drives) { m.drives(this, e, b); if (!e.removed) this.sync(e); return; }
    if (e.shy) e.shy--; if (e.hp > 0) this.breathe(e);
    if (e.hurt > 0) e.hurt--; if (e.cd > 0) e.cd--;
    if (e.hp <= 0) { if (m.dying?.(this, e, b)) { if (e.removed) return; } else if (++e.dead >= 20) { this.env.poof(e); if (e.fx) this.burst(e, r); this.remove(e); return; } }
    if (e.fx && e.hp > 0) this.suffer(e); // tickEffects
    if (e.hp > 0 && r.int(1000) < e.voice++) { e.voice = -m.quiet; if (!m.mute) this.say(e, 'ambient'); } // умер от яда или иссушения — уже молчит
    if (b.hurtBy && (e.tickCount - b.hurtBy.at > 100 || !(b.hurtBy.id < 0 ? p || this.replay : this.ai.find(b.hurtBy.id)))) b.hurtBy = null;
    // aiStep
    if (m.raids) enlist(b); m.wake?.(this, e, b); if (b.noJump > 0) b.noJump--;
    if (Math.abs(e.vx) < .003) e.vx = 0; if (Math.abs(e.vy) < .003) e.vy = 0; if (Math.abs(e.vz) < .003) e.vz = 0;
    b.xxa = f32(b.xxa * f32(.98)); b.zza = f32(b.zza * f32(.98)); // applyInput
    if (m.still ? m.still(e, b) : e.hp <= 0) { b.jumping = false; b.xxa = b.zza = 0; } else b.step(); m.ridden?.(this, e, b);
    this.walk(e, b); this.effects(e); if (e.removed) { if (m.nudges) this.pushOthers(e); return; } this.freeze(e);
    this.pushOthers(e); // умирающий тоже толкает (его самого — нет)
    if (m.baby && !m.ageless || m.adults) this.grow(e, r); if (m.undead && e.hp > 0) this.sunburn(e, b);
    if (e.picks && e.hp > 0) this.pick(e, b); m.live?.(this, e, b); if (m.turn) m.turn(b); else b.turnBody(); m.tick?.(this, e, b); if (e.removed) return;
    if (e.tickCount % 5 === 0) b.off = b.driven && !(e.type === 'ravager' && RAIDER.test(this.ai.find(e.crew?.[0] ?? -1)?.type ?? '')) ? MOVE | JUMP | LOOK : e.aboard === undefined || b.steed || b.cart ? 0 : JUMP; // updateControlFlags: везёт моба — правит седок; в лодке не прыгают
    if (e.aboard === undefined) this.sync(e); // седока ещё посадят на место (vehicle/boat.ts)
  }
  /** перемещать мобов и трогать блоки — для лодок */ touch(e: Mob) { this.effects(e); }
  /** изменилось видимое — послать клиенту */
  sync(e: Mob) {
    if (!this.changed.has(e)) { const q = this.sent.get(e.id); if (!q || q[1] !== e.x || q[2] !== e.y || q[3] !== e.z || q[4] !== e.yaw || q[5] !== e.head) { this.changed.add(e); return; } const p = this.pack(e); if ( p.length !== q.length || p.some((v, i) => v !== q[i])) this.changed.add(e); } // стоит — клиенту слать нечего
  }
  /** aiStep, pickUpItem: поднял и надел, если лучше; прежнее поднятое — на землю */
  private pick(e: Mob, b: Brain) {
    if (!griefs(this.env)) return;
    for (const o of this.env.loose(e, 1, 0)) {
      const q = (o as Ent & { item: Item }).item, id = q.id.replace('minecraft:', ''); if (o.removed || (BONES.test(e.type) ? /_spear$/.test(id) : id === 'glow_ink_sac')) continue;
      const tool = e.tool ?? (BONES.test(e.type) ? BOW : undefined), s = wants(q, e.worn, tool, BONES.test(e.type)); if (s === null) continue;
      const was = s < 0 ? tool : e.worn?.[s]; if (was && Math.max(f32(b.rnd.float() - f32(.1)), 0) < (e.sure?.includes(s) ? 2 : f32(.085))) this.env.toss(was, [e.x, e.y, e.z], 10);
      const n = s < 0 ? q.count : 1, got = { ...q, count: n }; this.env.grab(e, o, s < 0 || 'one'); if (s < 0) e.tool = got; else { (e.worn ??= [null, null, null, null])[s] = got; b.rnd.long(); /* playSeededSound */ }
      if (!e.sure?.includes(s)) (e.sure ??= []).push(s); e.keep = true; this.changed.add(e);
    }
  }
  /** isInWaterOrRain */
  rained(e: Mob) { return e.water > 0 || this.rainOn(e); }
  /** задыхается в стене; тонет: воздуха на 15 секунд, потом 2 урона в секунду */
  private breathe(e: Mob) {
    if (this.inWall(e)) this.hurt(e, 1, { fall: true }); if (e.aboard !== undefined && this.dunked(e)) { const v = this.env.list.find(o => o.id === e.aboard) as Mob | undefined; if (v && SHAKES.test(v.type)) this.getDown(e, v); } // dismountsUnderwater
    const lungs = MOBS[e.type].gills; if (!(typeof lungs === 'function' ? lungs(e) : lungs) && !e.fx?.has('water_breathing') && this.dunked(e) && nm(this.env.get(Math.floor(e.x), Math.floor(e.y + eyeH(e)), Math.floor(e.z))) !== 'bubble_column') { if (--e.air <= -20) { e.air = 0; this.hurt(e, 2, { fall: true }); } } else { const full = MOBS[e.type].lungs ?? 300; if (e.air < full) e.air = MOBS[e.type].lungs ? full : Math.min(full, e.air + 4); }
  }
  /** burnUndead: на солнце загорается на 8 секунд */
  private sunburn(e: Mob, b: Brain) {
    if (unburnt(this.ai.clock())) return; const br = b.magic();
    if (br > .5 && f32(b.rnd.float() * 30) < f32(f32(br - f32(.4)) * 2) && !this.rained(e) && this.sunlit(e) && !e.barding /* броня зомби-лошади (sunProtectionSlot) */) { const hat = e.worn?.[3]; if (hat) { e.worn![3] = wear(hat, b.rnd.int(2)); this.changed.add(e); } else e.fire = Math.max(e.fire ?? 0, 160); } // шлем бережёт, пока не сломается
  }

  // ─── урон ───
  /** Entity.thunderHit: 5 урона; кто-то превращается. Поджечь моба игра хочет, но не поджигает: ждёт, что счётчик огня был −1, а он у них 0 */
  thunder(e: Mob, fresh: boolean) { const m = MOBS[e.type]; if (m.zapped?.(this, e, fresh)) return; e.fire = Math.max(0, e.fire ?? 0) + 1; this.hurt(e, 5, { bolt: true }); this.changed.add(e); }
  /** hurtServer. Ответ — ранило ли */
  hurt(e: Mob, dmg: number, by: Blow = {}): boolean {
    if (by.player) this.hit = { id: e.id, at: this.env.time() }; if (e.raid) this.env.raids.of(e)?.gauge(); const m = MOBS[e.type], harm = (d = dmg) => this.harm(e, d, by);
    const alive = e.hp > 0, ok = m.hurt ? m.hurt(e, by, this.brain(e), harm, dmg) : harm(), k = alive && e.hp <= 0 && (by.by ?? -1) >= 0 ? this.ai.find(by.by!) : null; if (k) MOBS[k.type].slew?.(this, k, e, this.brain(k)); if (ok && HORDE.test(e.type)) this.rally(e, by); if (ok && by.player) this.env.feat?.('player_hurt_entity', { entity: whoOf(e), by: blowOf(this, by), dealt: dmg }); return ok;
  }
  /** 10 тиков после удара — только если сильнее прошлого (на разницу); броня; толчок 0.4 от бьющего */
  private harm(e: Mob, dmg: number, by: Blow) {
    if (e.hp <= 0 || e.removed) return false; dmg = Math.max(0, dmg); const m = MOBS[e.type], b = this.brain(e); b.noAction = 0; let full = true, d = dmg;
    if (e.cd > 10) { if (dmg <= e.last) return false; d = dmg - e.last; full = false; } else { e.cd = 20; e.hurt = 10; }
    e.last = dmg; const kit = e.worn ? armorOf([...Array(36).fill(null), ...e.worn]) : [0, 0], [ar, tough] = e.guard ?? [(m.armor ?? 0) + kit[0], kit[1]]; if (by.abyss) { /* ни броня, ни эффекты не спасают */ } else if (ar && !by.magic && (by.dir || by.player || by.bolt)) d *= 1 - Math.max(0, Math.min(20, Math.max(ar * .2, ar - d / (2 + tough / 4))) / 25 - (by.breach ?? 0)); // CombatRules.getDamageAfterAbsorb
    if (e.fx && !by.abyss) { const was = d; d = e.fx.soak(d); if (by.player && d < was) this.env.feat?.('damage_resisted', { n: was - d }); } if (e.worn && !by.abyss) d = warded(e.worn, by.blast ? 'explosion' : by.shot || by.arrow ? 'arrow' : by.fire === 'on' ? 'onFire' : by.fire ? 'inFire' : by.fall ? 'fall' : 'mob', d); /* ponytail: упал и утонул — одно и то же */ if (by.magic && m.ward !== undefined) d = by.by === e.id ? 0 : f32(d * m.ward);
    e.hp = f32(e.hp - d); if (d) this.env.noise('entity_damage', [e.x, e.y, e.z], e); if (by.player) e.byPlayer = this.env.time(); const who = by.by ?? (by.player ? -1 : null); if (who !== null && !by.mild) b.hurtBy = { id: who, at: e.tickCount };
    e.love = 0; if (!by.mild && !by.calm && (m.fears ? m.fears(by, e) : !by.fall)) b.scared = this.env.time();
    if (full && by.dir) this.knock(e, f32(.4), by.dir[0], by.dir[1]);
    if (e.hp <= 0) { if (full) this.say(e, 'death'); e.dead = 0; if (this.env.feat && this.env.time() - (e.byPlayer ?? -1e9) < 100) this.env.feat('player_killed_entity', { entity: whoOf(e), by: blowOf(this, by), own: !!by.player }); if (e.raid) this.env.raids.died(e, !!by.player); this.env.noise('entity_die', [e.x, e.y, e.z], e); this.loot(e, by); m.spared?.(e, b); if (e.hp <= 0) this.rose(e, b); } else if (full) { e.voice = -m.quiet; this.say(e, 'hurt'); }
    if (e.fx?.has('infested')) this.crawl(e); this.changed.add(e); return true;
  }
  /** canBeAffected: нежить не берут яд и регенерация, пауков и наутилусов — яд, иссушителя и скелета-иссушителя — иссушение, иссохшего — слабость */
  takes(e: Mob, id: string) { return !(/^(poison|regeneration)$/.test(id) && UNDEAD.test(e.type) || id === 'poison' && /(spider|nautilus)$/.test(e.type) || /^wither2?$/.test(id) && /^wither(_skeleton)?$/.test(e.type) || id === 'weakness' && e.type === 'parched'); }
  /** addEffect */
  afflict(e: Mob, id: string, ticks: number, amp = 0) { if (e.hp > 0 && this.takes(e, id)) (e.fx ??= new Effects()).add(id, ticks, amp); }
  heal(e: Mob, n: number) { const m = MOBS[e.type]; if (e.hp > 0) e.hp = f32(Math.min(m.maxHp?.(e) ?? m.hp, e.hp + n)); }
  /** мгновенное лечение и вред (HealOrHarmMobEffect): нежити — наоборот; k — доля силы */
  jolt(e: Mob, id: string, k: number, amp: number, by: Blow = {}) { if ((id === 'instant_damage') === UNDEAD.test(e.type)) this.heal(e, Math.trunc(k * (4 << amp) + .5)); else this.hurt(e, Math.trunc(k * (6 << amp) + .5), { ...by, magic: true }); }
  /** поворот следующего появления из записи */
  private taped() { const r = +(String(this.replay?.[0]?.[8]).split(':')[1] ?? NaN); return Number.isNaN(r) ? undefined : f32(r); }
  /** умер с эффектом: слизистость — два слизня, плетение — паутина рядом, ветровой заряд — порыв (onMobRemoved) */
  private burst(e: Mob, r: GameRandom) {
    const { env } = this, [x, y, z] = [e.x, e.y, e.z].map(Math.floor), web = 'minecraft:cobweb';
    if (e.fx!.has('wind_charged')) env.gale(e, e.x, e.y + e.tall! / 2, e.z, f32(3 + f32(r.float() * 2)));
    if (e.fx!.has('weaving') && griefs(env)) { const n = 2 + r.int(2), at = new Map<string, number[]>(); for (let i = 0; i < 15 && at.size < n; i++) { const p = [x - 1 + r.int(3), y - 1 + r.int(3), z - 1 + r.int(3)] as [number, number, number], s = env.get(...p); if (yields(s, 'cobweb') && sturdyTop(env.get(p[0], p[1] - 1, p[2]))) at.set(p.join(), p); } for (const p of at.values()) env.set(p[0], p[1], p[2], web); }
    if (e.fx!.has('oozing')) for (let n = Math.min(2, 24 - env.list.filter(o => o !== e && (o as Mob).type === 'slime' && Math.abs(o.x - e.x) < 2.5 + e.wide! && Math.abs(o.z - e.z) < 2.5 + e.wide! && o.y < e.y + e.tall! + 2 && o.y + 1 > e.y - 2).length); n > 0; n--) { const rot = this.taped() ?? f32(env.random() * 360), c = this.born('slime', e.x, e.y + .5, e.z); setSize(c, 2, MOBS.slime, this.brain(c), f32(f32(180 * c.head) / f32(Math.PI))); c.rot = rot; c.yaw = c.head; }
  }
  /** заражение: 1 из 10 ударов — выскочат чешуйницы (InfestedMobEffect.onMobHurt) */
  private crawl(e: Mob) {
    const r = this.brain(e).rnd; if (!(r.float() <= f32(.1))) return;
    for (let n = 1 + r.int(2); n > 0; n--) { const a = f32(f32(r.float() * f32(Math.PI)) - f32(Math.PI / 2)), k = Math.PI / 180, p = e.pitch * k, y = -e.rot * k, d = [Math.sin(y) * Math.cos(p) * .3, -Math.sin(p) * .45, Math.cos(y) * Math.cos(p) * .3], c = Math.cos(a), s = Math.sin(a);
      const rot = this.taped() ?? f32(this.env.random() * 360), o = this.born('silverfish', e.x, e.y + e.tall! / 2, e.z); o.rot = rot; o.yaw = o.head; o.vx = d[0] * c + d[2] * s; o.vy = d[1]; o.vz = d[2] * c - d[0] * s; this.env.sound(o, 'entity.silverfish.hurt', 1, 1); }
  }
  /** tickEffects */
  private suffer(e: Mob) {
    e.fx!.tick((id, f) => { if (e.hp <= 0) return;
      if (id === 'poison') { if (beats(f, 25) && e.hp > 1) this.hurt(e, 1, { magic: true }); } else if (id === 'wither') { if (beats(f, 40)) this.hurt(e, 1); } else if (id === 'regeneration') { if (beats(f, 50)) this.heal(e, 1); } else if (INSTANT.test(id)) this.jolt(e, id, 1, f.a); });
    if (e.fx!.list.length) this.env.swirl(e, e.fx!.list); else e.fx = undefined;
  }
  /** dropAllDeathLoot: добыча и опыт (детёныш — ничего); «убил игрок» — бил не позже 5 секунд назад */
  /** «Добыча» убийцы — на время смерти */ looting = 0;
  /** сколько вещей id выйдет из n с «Добычей» (enchanted_count_increase) */
  more(e: Mob, id: string, n: number) { const g = this.looting ? MOB_LOOT[e.type]?.[id.split('#')[0]] : undefined; if (!g?.add) return n; n = Math.max(0, n) + Math.floor(this.looting * f32(g.add[0] + this.env.random() * (g.add[1] - g.add[0])) + .5); return g.lim ? Math.min(n, g.lim) : n; }
  /** шанс чего-то с «Добычей» (random_chance_with_enchanted_bonus) */
  odds(e: Mob, id: string, plain: number) { const g = this.looting ? MOB_LOOT[e.type]?.[id]?.chance : undefined; return g ? g[0] + g[1] * (this.looting - 1) : plain; }
  private loot(e: Mob, by: Blow = {}) {
    this.looting = by.loot ?? 0; if (by.smelt) e.fire ||= 1; // «Заговор огня»: мясо сразу жареное (тег smelts_loot)
    const m = MOBS[e.type], R = this.env.random, mine = this.env.time() - (e.byPlayer ?? -1e9) < 100, gain = mine && !e.eaten && spills(this.env); if (!spills(this.env)) return void m.dies?.(this, e); /* седло и ноша — всё равно */ if (e.age < 0 && !m.monster) { if (m.pupXp && gain) this.env.xp(e, this.base(e)); return; }
    for (const d of m.loot) {
      if (d.player && !mine || d.gear && e.tool || d.chance && R() >= (d.gear ? d.chance + .01 * this.looting : this.odds(e, d.id.split('|')[0], d.chance))) continue; const n0 = d.min + Math.floor(R() * (d.max - d.min + 1)), ids = d.id.split('|'), id = ids[Math.floor(R() * ids.length)], n = this.more(e, id, n0);
      if (n > 0) this.env.drop(e, 0, e.fire! > 0 && COOKED[id] || id, n);
    }
    const bony = BONES.test(e.type), rnd = this.brain(e).rnd; let more = 0;
    if (e.type !== 'armor_stand' && (e.tool || bony || e.worn)) { // своё, что не выпало, — прибавка к опыту (getBaseExperienceReward)
      const sure = e.sure ?? [], bow = bony && !e.tool, off = spoils(rnd, e.lent ? e.worn?.map((q, i) => e.lent!.includes(i) ? null : q) : e.worn, e.lent?.includes(-1) ? undefined : bow ? BOW : e.tool, sure, mine, this.looting); for (const [q, s] of off) { this.env.toss(q, [e.x, e.y, e.z], 10); if (s < 0) e.tool = undefined; else e.worn![s] = null; }
      if (gain) [bow && !off.some(q => q[1] < 0) ? BOW : e.tool, ...e.worn ?? []].forEach((q, n) => { if (q && !sure.includes(n - 1)) more += 1 + rnd.int(3); });
    }
    m.dies?.(this, e); if (gain) this.env.xp(e, more + this.base(e));
  }
  /** опыт за моба без прибавки за вещи */
  private base(e: Mob): number { const m = MOBS[e.type], b = this.brain(e); return e.jockey ? 10 : m.xp === 'animal' ? 1 + b.rnd.int(3) : typeof m.xp === 'function' ? m.xp(e, b) : m.xp; }
  /** getExperienceReward: сколько дал бы сейчас, со всем, что на нём; детёныш животного — ничего (shouldDropExperience) */
  worth(e: Mob) {
    if (e.age < 0 && !MOBS[e.type].monster || e.type === 'armor_stand') return 0; const sure = e.sure ?? [], { rnd } = this.brain(e); let more = 0;
    const n = this.base(e); if (n > 0) [!e.tool && BONES.test(e.type) ? BOW : e.tool, ...e.worn ?? []].forEach((q, i) => { if (q && !sure.includes(i - 1)) more += 1 + rnd.int(3); }); return n + more;
  }
  /** createWitherRose: погиб от иссушителя (последним из мобов ранил он) — на этом месте роза иссушения, негде — предметом */
  private rose(e: Mob, b: Brain) {
    if (!b.hurtBy || b.hurtBy.id < 0 || this.ai.find(b.hurtBy.id)?.type !== 'wither') return; const [x, y, z] = [e.x, e.y, e.z].map(Math.floor), R = 'minecraft:wither_rose';
    if (griefs(this.env) && !this.env.get(x, y, z) && survives(R, (i, j, k) => this.env.get(x + i, y + j, z + k) ?? undefined, y - this.env.minY)) this.env.set(x, y, z, R); else this.env.drop(e, 0, 'wither_rose', 1);
  }
  private say(e: Mob, what: 'ambient' | 'hurt' | 'death') {
    const m = MOBS[e.type], b = this.brain(e), ev = m.sound?.(e, b, what) ?? `${e.age < 0 && m.babyVoice ? 'baby_' : ''}${m.voice ?? e.type}.${what}`; if (ev) this.env.sound(e, 'entity.' + ev, m.loud?.(e) ?? m.vol ?? 1, this.pitch(e));
  }
  /** getVoicePitch: детёныш — выше */
  pitch(e: Mob) { const r = this.brain(e).rnd, own = MOBS[e.type].tone; return own ? own(e, r) : tone(e, r); }

  // ─── для показа ───
  /** что надето и в руках — строкой; спрашивают каждый тик, а меняется редко: те же вещи — та же строка */
  private dressed = new WeakMap<Mob, { of: unknown[], text: string }>();
  private dress(e: Mob) {
    const w = e.worn, was = this.dressed.get(e), o = was?.of; if (o && o[0] === w?.[0] && o[1] === w?.[1] && o[2] === w?.[2] && o[3] === w?.[3] && o[4] === e.tool && o[5] === e.tool?.count) return was.text;
    const text = JSON.stringify([...w ?? [null, null, null, null], e.tool ?? null]); this.dressed.set(e, { of: [w?.[0], w?.[1], w?.[2], w?.[3], e.tool, e.tool?.count], text }); return text;
  }
  pack(e: Mob): MobView {
    const b = this.brains.get(e), m = MOBS[e.type], down = e.hp <= 0 && !(b && m.stands?.(b));
    return [e.id, e.x, e.y, e.z, e.yaw, e.head, m.nav === 'fly' ? wrap(e.pitch) : e.pitch, e.type, e.hurt > 0 || down ? 1 : 0, down ? e.dead + 1 : 0, e.onGround ? 1 : 0, b && m.eating?.(b) || 0, e.age < 0 ? 1 : 0, m.coat?.(e, b) ?? (e.shorn ? '-' : ''),
      (b?.angry ? 1 : 0) | (e.fire! > 0 ? 2 : 0) | (e.pose ? 32 : 0) | (b?.glad ? 4096 : 0) | (e.aboard !== undefined ? 1 << 25 : 0) | (e.fx?.has('glowing') ? 1 << 26 : 0) | (e.fx?.has('invisibility') ? 1 << 24 : 0) | (b && m.act?.(e, b) || 0), b?.swings ?? 0, ...(e.worn && e.type !== 'armor_stand' || e.tool ? [e.name, this.dress(e)] : e.name ? [e.name] : []) as [string?, string?]];
  }
  take() { const set = [...this.changed].map(e => { const p = this.pack(e); this.sent.set(e.id, p); return p; }), gone = this.gone; this.changed.clear(); this.gone = []; return { set, gone }; }
}

// ─── достижения (player/feats.ts) ───
/** чем ударили: снаряд, рука игрока, моб */
const blowOf = (w: Mobs, by: Blow): Facts['by'] => ({ type: by.what ?? (by.player ? 'player' : (by.by ?? -1) >= 0 ? (w.env.list.find(o => o.id === by.by) as Mob | undefined)?.type : undefined), holds: by.smash ? { id: 'minecraft:mace', count: 1 } : undefined, tags: [...by.shot ? ['is_projectile'] : [], ...by.smash ? ['mace_smash'] : []] });
