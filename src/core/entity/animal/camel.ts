// Верблюд (Camel, CamelAi) и кадавр верблюда (CamelHusk): ум с памятью – гуляет, перешагивает заборы, раз в 20 секунд может лечь или встать; кактус – корм, пара, детёныш.
// Верхом (без приручения, седло): вместо прыжка – рывок с отдыхом 55 тиков, лежачего поднимает «вперёд», бегом – быстрее. Окно, седло, падение – как у лошади (horse.ts)
// ponytail: второй седок не садится (игрок у нас один), караваны кадавров с наездниками сами не появляются
import { boxesNear, f32, freePosition, nm, onPos, secTouch, speedFactor } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { drop, tone, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { state, type Brain } from '../ai/brain.ts';
import { clamp, wrap } from '../ai/angles.ts';
import { gate, lasting, mindOf, nothing, when, type Plan } from '../ai/mind.ts';
import { adult, hurt, living, tempting } from '../ai/sensor.ts';
import { born, think } from '../monster/hoglin.ts';
import { countdown, court, followAdult, glance, panic, tempted } from '../ai/behavior/animal.ts';
import { follow, gaze, lookOut } from '../ai/behavior/look.ts';
import { stroll, swim, walkOut } from '../ai/behavior/walk.ts';
import { S as H, feed, push, steed } from './horse.ts';

/** сколько тиков ложится, встаёт; отдых после рывка */
export const DOWN = 40, UP = 52, REST = 55;
const HP = 32, W = f32(1.7), TALL = f32(2.375), LOW = f32(TALL - f32(1.43)), PUP = f32(.95), FOOD: Record<string, number[]> = { cactus: [2, 10, 0], rabbit_foot: [2, 10, 0] };
const S = state(() => ({ /** отдых до следующего рывка; несётся ли */ rest: 0, dash: false, /** последняя рана: тик мира, испугала ли */ blow: null as { at: number, scary: boolean } | null }));
const kneel = (e: Mob) => e.kneel ??= { down: false, t: UP + 1 }, sits = (e: Mob) => kneel(e).down, turning = (e: Mob) => { const k = kneel(e); return k.t < (k.down ? DOWN : UP); };
/** refuseToMove: лежит, ложится или встаёт */
const refuses = (e: Mob) => sits(e) || turning(e), ridden = (e: Mob) => !!e.rider && !!e.saddle;
const size = (baby: boolean, down: boolean): [number, number, number] => baby ? down ? [PUP, f32(.425), f32(.41)] : [PUP, f32(1.4), f32(1.38)] : down ? [W, LOW, f32(.845)] : [W, TALL, f32(2.275)];
/** setPose: другая высота; встаёт в тесноте — сдвигается (fudgePositionAfterSizeChange) */
function pose(w: Pick<Mobs['env'], 'get' | 'minY'>, e: Mob, down: boolean, t: number) {
  const was = sits(e), h = e.tall!, [, H] = size(e.age < 0, down); e.kneel = { down, t }; if (was === down) return; e.tall = H; if (down) return;
  const p = freePosition(w.get, w.minY, [e.x, e.y + h / 2, e.z], [1e-6, f32(H - h) + 1e-6], [e.wide! * 2, H]); if (p) { e.x = p[0]; e.y = p[1] - H / 2; e.z = p[2]; secTouch(e); }
}
const say = (b: Brain, what: string) => b.env.sound(b.e, `entity.${b.e.type}.${what}`, f32(.8), tone(b.e, b.rnd));
function sit(b: Brain) { if (sits(b.e)) return; say(b, 'sit'); pose(b.env, b.e, true, 0); }
function stand(b: Brain) { if (!sits(b.e)) return; say(b, 'stand'); pose(b.env, b.e, false, 0); }
const jumpUp = (b: Brain) => pose(b.env, b.e, false, UP + 1);
/** canCamelChangePose: поместится ли */
function fits(b: Brain) {
  const { e, env } = b, h = size(e.age < 0, !sits(e))[1], w = e.wide!, a = [e.x - w, e.y, e.z - w, e.x + w, e.y + h, e.z + w];
  return !boxesNear(env.get, env.minY, a, [0, 0, 0]).some(q => q[0] < a[3] - 1e-7 && q[3] > a[0] + 1e-7 && q[1] < a[4] - 1e-7 && q[4] > a[1] + 1e-7 && q[2] < a[5] - 1e-7 && q[5] > a[2] + 1e-7);
}
/** RandomSitting */
const rest = (b: Brain) => lasting(b, [], {
  can: () => { const { e } = b; return !(e.water > 0) && kneel(e).t >= 400 && e.onGround && !ridden(e) && fits(b); },
  start: () => { if (sits(b.e)) stand(b); else if (!mindOf(b).has('panic')) sit(b); },
});
/** canParent */
const parent = (e: Mob) => !e.rider && e.age >= 0 && e.hp >= HP;
function plan(b: Brain): Plan {
  const { e } = b, free = () => !refuses(e), bolt = panic(b, 4), go = bolt.go; bolt.go = t => { const m = mindOf(b); if (m.has('hurt') || m.has('panic')) jumpUp(b); return go(t); }; // CamelPanic: вскакивает
  return {
    sensors: [living(b), hurt(b, () => { const w = S(b).blow; return w?.scary ? { at: w.at, who: null } : null; }), tempting(b), adult(b)], needs: {}, day: [[0, 'idle']], first: [['idle', []]],
    acts: [
      ['core', [[0, swim(b)], [1, bolt], [2, lookOut(b)], [3, walkOut(b)], [4, countdown(b, 'temptCd')], [5, countdown(b, 'gazeCd')]]],
      ['idle', [[0, glance(b, 6, [30, 60])], [1, court(b, 1, 2, o => parent(e) && parent(o))], [2, gate(b, [], [[tempted(b, 2.5, () => e.age < 0 ? 2.5 : 3.5), 1], [when(free, followAdult(b, [5, 16], 2.5)), 1]])], [3, gaze(b, [150, 250], 30)],
        [4, gate(b, ['!walk'], [[when(free, stroll(b, 2)), 1], [when(free, follow(b, 2, 3)), 1], [rest(b), 1], [nothing(b, 30, 60), 1]])]]],
    ],
  };
}
const start = born(plan)!;
/** tickRidden, travel */
function drive(w: Mobs, e: Mob, b: Brain) {
  const r = e.rider, s = S(b); b.air = f32(.02);
  if (r && r.jump !== undefined) { if (e.saddle && !refuses(e) && s.rest <= 0) { say(b, 'dash'); s.dash = true; s.rest = REST; if (e.onGround) H(b).leap = r.jump >= 90 ? 1 : f32(f32(.4) + f32(f32(f32(.4) * r.jump) / 90)); } r.jump = undefined; } // handleStartJump, onPlayerJump
  if (r && e.saddle && e.hp > 0) {
    const no = refuses(e), [fwd, side] = push(r.fwd, r.side); b.jumping = false; b.path = null; b.zza = no ? 0 : fwd <= 0 ? f32(fwd * .25) : fwd; b.xxa = no ? 0 : f32(side * .5);
    if (!no) { e.rot = f32(r.yaw % 360); e.pitch = f32(r.pitch * .5); } e.yaw = e.head = e.rot;
    if (e.onGround) {
      const k = H(b).leap; if (k) { // executeRidersJump: рывок
        const { get } = w.env, a = f32(e.rot * f32(Math.PI / 180)), at = speedFactor(get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))), v = f32(f32(22.2222) * k) * camel.speed * (at === 1 ? speedFactor(get(...onPos(e, f32(.999999), get))) : at);
        e.vx += -msin(a) * v; e.vz += mcos(a) * v; e.vy += f32(f32(1.4285) * k) * f32(camel.leap! * (nm(get(...onPos(e, f32(.500001), get))) === 'honey_block' ? .5 : 1));
      }
      H(b).leap = 0;
    }
    b.speed = f32(camel.speed + (r.run && s.rest === 0 ? f32(.1) : 0)); b.air = f32(b.speed * f32(.1)); if (fwd > 0 && sits(e) && !turning(e)) stand(b);
  }
  if (refuses(e) && e.onGround) { e.vx = e.vz = 0; b.xxa = b.zza = 0; }
}
/** шаг: по песку и сухому бетону — мягче (CAMEL_SAND_STEP_SOUND_BLOCKS) */
const SAND = /^(sand|red_sand|suspicious_sand|\w+_concrete_powder)$/;
export const camel: Kind = {
  ...steed, w: 1.7, h: 2.375, eye: 2.275, baby: [.95, 1.4, 1.38], posed: e => size(e.age < 0, sits(e)), hp: HP, maxHp: () => HP, speed: f32(.09), leap: f32(.42), step: 1.5, fences: true, neck: 30, seat: 2, seatBack: -.5, food: /^cactus$/, loot: [],
  goals: () => {}, begin: (w, e, b) => { kneel(e).t++; return start(w, e, b); }, think: b => { think(b).choose(); },
  steer: b => { if (b.op === 'move' && sits(b.e) && !turning(b.e) && fits(b)) stand(b); b.steer(); }, heads: b => ridden(b.e) ? 'still' : undefined, turn: b => { if (!refuses(b.e)) b.turnBody(); },
  ridden: drive, tread: (w, e, _b, on) => w.env.sound(e, `entity.${e.type}.step${SAND.test(nm(on)) ? '_sand' : ''}`, e.type === 'camel' ? 1 : f32(.4), 1),
  use: (w, e, item, b) => {
    if (e.rider) return null;
    if (item === 'shears' && e.saddle) { w.env.drop(e, 2, 'saddle', 1); e.saddle = false; w.env.sound(e, 'item.saddle.unequip', 1, 1); return 'shear'; }
    if (w.kind(e).food!.test(item)) return feed(w, e, b, item, FOOD, e.type === 'camel' ? /^cactus$/ : /^$/) ? 'fed' : null; if (e.age < 0) return null;
    if (item === 'saddle' && !e.saddle) { e.saddle = true; w.env.sound(e, `entity.${e.type}.saddle`, 1, 1); b.rnd.double(); return 'fed'; }
    H(b).eats = false; return 'ride';
  },
  tick: (w, e, b) => {
    steed.tick!(w, e, b); const s = S(b); if (s.dash && s.rest < 50 && (e.onGround || e.water > 0 || e.lava > 0)) s.dash = false;
    if (s.rest > 0 && --s.rest === 0) w.env.sound(e, `entity.${e.type}.dash_ready`, 1, 1);
    if (refuses(e)) { const d = wrap(f32(e.yaw - e.head)); e.head = f32(f32(e.head + d) - clamp(d, 30)); } if (sits(e) && e.water > 0) jumpUp(b);
  },
  hurt: (e, by, b, harm, dmg) => { if (e.hp > 0 && !e.removed && !(e.cd > 10 && dmg <= e.last)) jumpUp(b); const ok = harm(); if (ok) { S(b).blow = { at: b.env.time(), scary: !by.fall && !by.mild }; b.rnd.int(3); } return ok; }, // actuallyHurt: вскочил раньше раны; дыбов у него нет
  hatch: undefined, child: () => ({}), coat: e => ['', '', 1, e.saddle ? 1 : '', '', ''].join(':'),
  act: (e, b) => (sits(e) ? 64 : 0) | (turning(e) ? 128 : 0) | (e.rider ? 256 : 0) | (S(b).dash ? 512 : 0) | (S(b).rest > 0 ? 1024 : 0),
};
export const camel_husk: Kind = { ...camel, baby: undefined, food: /^rabbit_foot$/, loot: [drop('rotten_flesh', 2, 3)] };
