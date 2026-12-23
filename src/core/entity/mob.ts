// Мобы (5е, шаг 1): LivingEntity без ИИ — падает, скользит, плавает, получает урон и толчок, умирает (20 тиков лежит). Ходить и нападать — шаг 2.
// Порядок тика — как в игре: baseTick (течение, перезарядка урона, смерть, голос) → aiStep (малая скорость — в ноль, всплывает — FloatGoal,
// travel) → блоки, через которые прошёл → толкает соседей (pushEntities). Размеры, здоровье, звуки — EntityTypes и классы мобов.
import { bubble } from './tnt.ts';
import { box, boxesNear, eachInside, f32, fluidPush, friction, move, nm, onPos, secTouch, type Ent, type Get } from './base.ts';

export type Mob = Ent & { kind: 'mob', type: string, /** поворот тела, головы и наклон головы (градусы) */ yaw: number, head: number, pitch: number, hp: number,
  /** damageCooldownTime, lastHurt, hurtTime, deathTime */ cd: number, last: number, hurt: number, dead: number, fall: number, /** ambientSoundTime */ voice: number, water: number, lava: number, /** последним бил игрок */ byPlayer?: boolean };
type Kind = { w: number, h: number, eye: number, hp: number, armor?: number, xp: 'animal' | number, /** громкость голоса */ vol?: number, /** getAmbientSoundInterval */ quiet: number, mute?: boolean, /** FloatGoal */ swims: boolean, noFall?: boolean };
const animal = { quiet: 120, xp: 'animal' as const, swims: true }, monster = { quiet: 80, xp: 5 };
export const MOBS: Record<string, Kind> = {
  cow: { ...animal, w: .9, h: 1.4, eye: 1.3, hp: 10, vol: .4 }, pig: { ...animal, w: .9, h: .9, eye: .765, hp: 10 }, sheep: { ...animal, w: .9, h: 1.3, eye: 1.235, hp: 8 }, chicken: { ...animal, w: .4, h: .7, eye: .644, hp: 4, noFall: true },
  zombie: { ...monster, w: .6, h: 1.95, eye: 1.74, hp: 20, armor: 2, swims: false }, skeleton: { ...monster, w: .6, h: 1.99, eye: 1.74, hp: 20, swims: false }, creeper: { ...monster, w: .6, h: 1.7, eye: 1.445, hp: 20, swims: true, mute: true }, spider: { ...monster, w: 1.4, h: .9, eye: .65, hp: 16, swims: true },
};
/** удар: dir — откуда (сущность → бьющий), нет — без толчка */
export type Blow = { dir?: number[], player?: boolean };
export type MobEnv = {
  get: Get, minY: number, random: () => number, list: Ent[], nextId: () => number,
  sound: (e: Mob, ev: string, vol: number, pitch: number) => void,
  /** исчез после смерти (событие 60 — облачка) */ poof: (e: Mob) => void,
  /** опыт за убитого игроком (dropExperience) */ xp: (e: Mob, n: number) => void,
  /** нить и плиты (true — клетка пройдена) */ inside: (x: number, y: number, z: number, s: string, e: Ent, from: number[], to: number[]) => boolean,
  player: () => Ent | null,
};
const GRAVITY = .08, tri = () => Math.random() - Math.random(); // высота голоса — не из random сцены

export class Mobs {
  env: MobEnv; changed = new Set<Mob>(); gone: number[] = []; private sent = new Map<number, string>();
  constructor(env: MobEnv) { this.env = env; }
  spawn(type: string, x: number, y: number, z: number, yaw = 0) {
    const m = MOBS[type]; if (!m) return null;
    const e: Mob = { id: this.env.nextId(), kind: 'mob', type, wide: f32(m.w) / 2, tall: f32(m.h), x, y, z, vx: 0, vy: 0, vz: 0, xo: x, yo: y, zo: z, tickCount: 0, removed: false, onGround: false, support: null, path: [],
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

  tick(e: Mob) {
    const m = MOBS[e.type], get = this.env.get; e.xo = e.x; e.yo = e.y; e.zo = e.z;
    const fl = fluidPush(e, get); e.water = fl.water; e.lava = fl.lava; if (fl.water > 0) e.fall = 0; // baseTick → updateFluidInteraction
    if (fl.lava > 0) { e.fall *= .5; this.hurt(e, 4); } // lavaHurt. ponytail: не горит — огонь на мобах в шаге 2
    if (e.y < this.env.minY - 64) { this.remove(e); return; }
    if (e.hurt > 0) e.hurt--; if (e.cd > 0) e.cd--;
    if (e.hp <= 0) { if (++e.dead >= 20) { this.env.poof(e); this.remove(e); return; } }
    else if (Math.floor(Math.random() * 1000) < e.voice++) { e.voice = -m.quiet; if (!m.mute) this.say(e, 'ambient'); }
    if (Math.abs(e.vx) < .003) e.vx = 0; if (Math.abs(e.vy) < .003) e.vy = 0; if (Math.abs(e.vz) < .003) e.vz = 0;
    if (m.swims && e.hp > 0 && (fl.water > (m.eye < .4 ? 0 : .4) || fl.lava > 0) && this.env.random() < .8) e.vy += f32(.04); // FloatGoal → jumpInLiquid
    this.travel(e, fl.water > 0, fl.lava > 0);
    this.effects(e); if (e.removed) return;
    if (e.type === 'chicken' && !e.onGround && e.vy < 0) e.vy *= .6; // Chicken.aiStep
    if (e.hp > 0) this.pushOthers(e);
    if (JSON.stringify(this.pack(e)) !== this.sent.get(e.id)) this.changed.add(e); // стоит — клиенту слать нечего
  }
  /** что видит клиент */
  pack(e: Mob) { return [e.id, e.x, e.y, e.z, e.yaw, e.head, e.pitch, e.type, e.hurt > 0 || e.hp <= 0 ? 1 : 0, e.hp <= 0 ? e.dead + 1 : 0, e.onGround ? 1 : 0] as [number, number, number, number, number, number, number, string, number, number, number]; }
  take() { const set = [...this.changed].map(e => { const p = this.pack(e); this.sent.set(e.id, JSON.stringify(p)); return p; }), gone = this.gone; this.changed.clear(); this.gone = []; return { set, gone }; }

  /** LivingEntity.travel без нажатий: в воздухе (трение блока × 0.91, вниз 0.08, × 0.98), в воде (× 0.8, вниз 0.08 / 16), в лаве (× 0.5, вниз 0.08 / 4) */
  private travel(e: Mob, water: boolean, lava: boolean) {
    const get = this.env.get, falling = e.vy <= 0, y0 = e.y; let fr = 1;
    if (!water && !lava && e.onGround) { const p = onPos(e, f32(.500001), get); fr = friction(get(p[0], p[1], p[2])); }
    e.path = []; move(e, get, this.env.minY, GRAVITY);
    if (!water && !lava) { if (e.y < y0) e.fall += y0 - e.y; if (e.onGround) this.land(e); } // checkFallDamage
    if (water) { const k = f32(.8); e.vx *= k; e.vy *= k; e.vz *= k; e.vy = falling && Math.abs(e.vy - .005) >= .003 && Math.abs(e.vy - GRAVITY / 16) < .003 ? -.003 : e.vy - GRAVITY / 16; } // getFluidFallingAdjustedMovement
    else if (lava) { e.vx *= .5; e.vy = e.vy * .5 - GRAVITY / 4; e.vz *= .5; }
    else { const k = f32(fr * f32(.91)); e.vx *= k; e.vy = (e.vy - GRAVITY) * f32(.98); e.vz *= k; }
  }
  /** causeFallDamage: дальше 3 блоков — по урону за блок; курица — нет. ponytail: сено, слизь и мёд не смягчают — шаг 2 */
  private land(e: Mob) {
    const n = Math.floor(e.fall + 1e-6 - 3); e.fall = 0; if (n <= 0 || MOBS[e.type].noFall || e.hp <= 0) return;
    this.env.sound(e, MOBS[e.type].xp === 5 ? n > 4 ? 'entity.hostile.big_fall' : 'entity.hostile.small_fall' : n > 4 ? 'entity.generic.big_fall' : 'entity.generic.small_fall', 1, 1); this.hurt(e, n);
  }
  private say(e: Mob, what: 'ambient' | 'hurt' | 'death') { this.env.sound(e, `entity.${e.type}.${what}`, MOBS[e.type].vol ?? 1, tri() * .2 + 1); }

  /** hurtServer: 10 тиков после удара — только если сильнее прошлого (на разницу); броня; толчок 0.4 от бьющего. Ответ — ранило ли */
  hurt(e: Mob, dmg: number, by: Blow = {}) {
    if (e.hp <= 0 || e.removed) return false; dmg = Math.max(0, dmg); let full = true, d = dmg;
    if (e.cd > 10) { if (dmg <= e.last) return false; d = dmg - e.last; full = false; } else { e.cd = 20; e.hurt = 10; }
    e.last = dmg; const ar = MOBS[e.type].armor ?? 0; if (ar && (by.dir || by.player)) d *= 1 - Math.min(20, Math.max(ar * .2, ar - d / 2)) / 25; // CombatRules.getDamageAfterAbsorb
    e.hp = f32(e.hp - d); if (by.player) e.byPlayer = true;
    if (full && by.dir) this.knock(e, .4, by.dir[0], by.dir[1]);
    if (e.hp <= 0) { if (full) this.say(e, 'death'); e.dead = 0; const x = MOBS[e.type].xp; if (e.byPlayer) this.env.xp(e, x === 'animal' ? 1 + Math.floor(this.env.random() * 3) : x); } else if (full) this.say(e, 'hurt');
    this.changed.add(e); return true;
  }
  /** LivingEntity.knockback: (x, z) — откуда ударили */
  knock(e: Mob, power: number, x: number, z: number) {
    while (x * x + z * z < f32(1e-5)) { x = tri() * .01; z = tri() * .01; } const l = Math.hypot(x, z);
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
