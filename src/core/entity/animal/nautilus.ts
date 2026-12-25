// Наутилус (Nautilus, NautilusAi) и зомби-наутилус (ZombieNautilus): ум с памятью – плавают, идут за рыбой, раз в 2–3 минуты могут напасть на фугу, обидчика таранят.
// Приручаются рыбой фугу; верхом в седле плывут, куда смотрит игрок, вместо прыжка – рывок; пока сидишь – воздух не тратится. Обычный без воды сохнет, зомби днём горит (броня спасает).
// ponytail: поводка нет; утопленники верхом на зомби-наутилусах сами не появляются
import { f32, nm, onPos, speedFactor, type Ent } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { fluidOf } from '../../world/fluid.ts';
import { animal, drop, shaky, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { state, type Brain } from '../ai/brain.ts';
import { wrap } from '../ai/angles.ts';
import { PT } from '../ai/path.ts';
import { gaze, swimmer } from '../ai/swim.ts';
import { gate, mindOf, type Plan } from '../ai/mind.ts';
import { adult, hurt, idleSensor, living, tempting } from '../ai/sensor.ts';
import { born, think } from '../monster/hoglin.ts';
import { countdown, court, panic, tempted } from '../ai/behavior/animal.ts';
import { charge } from '../ai/behavior/charge.ts';
import { attack } from '../ai/behavior/fight.ts';
import { follow, lookOut } from '../ai/behavior/look.ts';
import { paddle, walkOut } from '../ai/behavior/walk.ts';
import { ARMOR, leaves, shut, stable, worn } from './horse.ts';
import { settle } from './happyGhast.ts';
import { under } from './undeadHorse.ts';
import { gasp } from './water.ts';

const TAMES = /^pufferfish(_bucket)?$/, FOOD = /^((cooked_)?(cod|salmon)|(cod|salmon|tropical_fish|pufferfish)_bucket|tropical_fish|pufferfish)$/, MEAL: Record<string, number> = { cod: 2, cooked_cod: 5, salmon: 2, cooked_salmon: 6, tropical_fish: 1, pufferfish: 1 };
const HP = 15, REST = 40, D = f32(Math.PI / 180), dead = (e: Mob) => e.type === 'zombie_nautilus';
const S = state(() => ({ /** отдых от рывка; несётся; рывок ждёт — с какой силой; был ли седок */ rest: 0, dash: false, leap: 0, sat: false, /** последняя рана */ blow: null as { at: number, scary: boolean } | null }));
const say = (w: Mobs, e: Mob, b: Brain, what: string) => w.env.sound(e, `entity.${e.type}.${what}${under(e, b) ? '' : '_land'}`, 1, w.pitch(e));
const eats = (w: Mobs, e: Mob) => w.env.sound(e, `entity.${e.age < 0 ? 'baby_' : ''}${e.type}.eat`, 1, w.pitch(e));
/** isInWater — и для игрока */
const soaked = (b: Brain, o: Ent) => o.kind === 'mob' ? (o as Mob).water > 0 : fluidOf(b.env.get(Math.floor(o.x), Math.floor(o.y), Math.floor(o.z)) ?? undefined)?.t === 'water';
const fits = (b: Brain, o: Ent) => b.far(o) <= b.range ** 2 && !!b.enemy(o.id);
/** findNearestValidAttackTarget: обидчик, а раз в 2–3 минуты – через раз ближняя фугу */
function prey(b: Brain) {
  const { e, env } = b, m = mindOf(b); if (m.has('breed') || !(e.water > 0) || e.age < 0 || e.tame) return null;
  const mad = m.get('mad'), o = mad && (mad.kind !== 'player' ? mad.removed || (mad as Mob).hp <= 0 ? null : mad : env.taped() ? null : env.player()); if (o && soaked(b, o) && fits(b, o)) return o;
  if (m.has('foeCd')) return null; m.set('foeCd', m.lvl.int(1201) + 2400); if (m.lvl.float() < .5) return null; return m.get('seen')?.first(q => (q as Mob).type === 'pufferfish' && soaked(b, q));
}
function plan(b: Brain): Plan {
  const z = dead(b.e), core = [...z ? [] : [panic(b, f32(1.6))], lookOut(b), walkOut(b), countdown(b, 'temptCd'), countdown(b, 'chargeCd'), countdown(b, 'foeCd')], near = () => b.e.age < 0 ? 2.5 : 3.5;
  const idle = [...z ? [] : [court(b, f32(.4))], tempted(b, f32(z ? .9 : 1.3), near), attack(b, () => prey(b)), gate(b, ['!walk'], [[paddle(b, 1), 2], [follow(b, 1, 3), 3]], false, [], true)];
  return {
    sensors: [living(b), adult(b), idleSensor(), hurt(b, () => { const w = S(b).blow; return w?.scary ? { at: w.at, who: null } : null; }), tempting(b)], needs: {}, day: [[0, 'idle']], first: [['fight', ['target', '!tempt', '!breed', '!chargeCd']], ['idle', []]],
    acts: [['core', core.map((a, i) => [i, a])], ['idle', idle.map((a, i) => [i + 1, a])], ['fight', [[0, charge(b, { rest: 80, speed: z ? .5 : .6, force: 2, far: 12, sight: 11, dmg: 3, sound: `entity.${b.e.type}.dash`, may: o => !!b.enemy(o.id) })]]]],
  };
}
/** tickRidden, getRiddenInput: плывёт, куда смотрит седок; рывок – туда же */
function ridden(w: Mobs, e: Mob, b: Brain) {
  const r = e.rider, s = S(b), wet = e.water > 0; if (!r) return;
  if (r.jump !== undefined) { if (e.saddle && s.rest <= 0) { say(w, e, b, 'dash'); s.dash = true; s.leap = r.jump >= 90 ? 1 : f32(f32(.4) + f32(f32(f32(.4) * r.jump) / 90)); } r.jump = undefined; }
  if (!e.saddle || e.hp <= 0) return; const a = f32(r.pitch * D), back = r.fwd < 0 ? -.5 : 1; b.jumping = false; b.path = null; b.op = 'wait';
  b.xxa = r.side; b.zza = r.fwd ? f32(mcos(a) * back) : 0; b.yya = r.fwd ? f32(-msin(a) * back) : 0;
  e.rot = e.yaw = e.head = f32(e.rot + f32(f32(wrap(f32(r.yaw - e.rot))) * .5)); e.pitch = f32(r.pitch * .5);
  if (s.leap) { // executeRidersJump
    const { get } = w.env, own = speedFactor(get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))), slow = wet || own !== 1 ? own : speedFactor(get(...onPos(e, f32(.999999), get))), y = f32(-r.yaw * D), k = f32(f32(f32(wet ? 1.2 : .5)) * s.leap) * w.kind(e).speed * slow;
    e.vx += f32(msin(y) * mcos(a)) * k; e.vy += -msin(a) * k; e.vz += f32(mcos(y) * mcos(a)) * k; s.leap = 0; s.rest = REST; s.dash = true;
  }
  b.speed = f32(f32(wet ? .0325 : .02) * f32(w.kind(e).speed)); b.air = f32(b.speed * f32(.1));
}
const swims = (fast: number) => swimmer(fast, .011, 0, true);
const shell = (speed: number): Kind => ({
  ...animal, w: .875, h: f32(.95), eye: f32(.2751), hp: HP, speed, hit: 3, heavy: f32(.3), swims: false, steady: true, nav: 'swim', paces: true, sinks: () => false, sinksRidden: true, malus: { ...animal.malus, [PT.WATER]: 0 }, neck: 1, nod: 1, food: FOOD, loot: [], seat: 1.1375,
  goals: () => {}, value: () => 0, tread: () => {}, steer: swims(speed), gaze: b => gaze(b, 10), area: e => e.age >= 0 && !e.saddle ? 32 : 16, begin: born(plan), think: b => { think(b).choose(); if (b.e.tame) settle(b, b.e.age >= 0 && !b.e.saddle ? 32 : 16, 8); }, ridden, stable, gone: shut,
  exit: (_w, e) => [e.x, e.y + e.tall!, e.z],
  tick: (w, e, b) => {
    leaves(w, e, b); const s = S(b), r = b.rnd; if (e.rider && (!s.sat || w.env.time() % 40 === 0)) w.env.bless('breath_of_the_nautilus', 60); s.sat = !!e.rider;
    if (s.dash && s.rest < 35) s.dash = false; if (s.rest > 0 && --s.rest === 0) say(w, e, b, 'dash_ready');
    if (e.water > 0) { const v = Math.sqrt(e.vx * e.vx + e.vy * e.vy + e.vz * e.vz); if (r.float() < Math.max(f32(.15), Math.min(1, v * 2))) { r.double(); r.float(); r.float(); r.float(); } } // spawnBubbles: сами пузырьки – у отрисовки
  },
  hurt: (_e, by, b, harm) => {
    const ok = harm(); if (!ok) return ok; S(b).blow = { at: b.env.time(), scary: !by.fall && !by.mild }; const m = mindOf(b), o = by.player ? b.env.player() : by.by !== undefined ? b.env.find(by.by) : null;
    if (m && o && fits(b, o)) { m.forget('lost'); m.setFor('mad', o, 400); } return ok; // setAngerTarget
  },
  use: (w, e, item, b) => {
    if (e.age < 0) return undefined; if (e.rider) return null; const { env } = w, armor = /^(\w+)_nautilus_armor$/.exec(item)?.[1];
    if (item === 'shears' && (e.barding || e.saddle)) { // attemptToShearEquipment: сперва броня
      if (e.barding) { env.drop(e, 1.1375, e.barding + '_nautilus_armor', 1); e.barding = undefined; e.guard = undefined; env.sound(e, 'item.armor.unequip_nautilus', 1, 1); } else { env.drop(e, 1.1375, 'saddle', 1); e.saddle = false; env.sound(e, 'item.saddle.unequip', 1, 1); } return 'shear';
    }
    if (!e.tame) { if (!TAMES.test(item)) return null; if (b.rnd.int(3) === 0) { e.tame = true; b.path = null; env.hearts(e, 7); } else env.smoke(e); eats(w, e); return 'fed'; }
    if (FOOD.test(item)) { if (e.hp >= HP) return undefined; e.hp = Math.min(HP, e.hp + (MEAL[item] ? MEAL[item] * 2 : 1)); eats(w, e); return 'fed'; }
    if (item === 'saddle' && !e.saddle) { e.saddle = true; worn(w, e, b, 'saddle'); return 'fed'; }
    if (armor && ARMOR[armor] && !e.barding) { e.barding = armor; e.guard = ARMOR[armor]; worn(w, e, b, 'armor'); return 'fed'; }
    return 'ride';
  },
  ate: eats, dies: (w, e) => { if (e.barding) w.env.drop(e, 0, e.barding + '_nautilus_armor', 1); if (e.saddle) w.env.drop(e, 0, 'saddle', 1); e.barding = undefined; e.saddle = false; },
  hatch: (w, e) => { e.mem = { foeCd: 2400 + Math.floor(w.env.random() * 1201) }; if (dead(e) && /\bwarm_ocean$/.test(w.env.biome(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)))) e.skin = 'coral'; },
  sound: (e, b, what) => `${e.age < 0 ? 'baby_' : ''}${e.type}.${what}${under(e, b) ? '' : '_land'}`,
  coat: e => [e.skin ?? '', '', e.tame ? 1 : '', e.saddle ? 1 : '', e.barding ?? '', ''].join(':'), act: (e, b) => (e.rider ? 256 : 0) | (S(b).dash ? 512 : 0) | (S(b).rest > 0 ? 1024 : 0),
});
export const nautilus: Kind = { ...shell(1), baby: [.4375, f32(f32(.95) * .5), f32(f32(.2751) * .5)], loot: [drop('nautilus_shell', 1, 1, { player: true, chance: .05 })], gills: true, wake: gasp, child: (_w, a) => ({ tame: a.tame }) };
export const zombie_nautilus: Kind = { ...shell(f32(1.1)), gills: true, undead: true, loot: [drop('rotten_flesh', 0, 3, { player: true })] };
