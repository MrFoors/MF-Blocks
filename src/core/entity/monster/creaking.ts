// Скрипун (Creaking, CreakingAi): стоит, пока на него смотрят; отвернулся – идёт и бьёт. Рождён сердцем (block/entity/creakingHeart.ts) – неуязвим и дальше 32 блоков от него не уходит;
// сломали сердце – дёргается и рассыпается. Из яйца призыва – сам по себе, хватает одного удара
import { box, f32, type Ent } from '../base.ts';
import { monster, tone, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { mcos, msin } from '../../mth.ts';
import { state, type Brain } from '../ai/brain.ts';
import { PT } from '../ai/path.ts';
import { gate, mindOf, nothing, when, type Plan, type Sensor } from '../ai/mind.ts';
import { living, prey } from '../ai/sensor.ts';
import { glance } from '../ai/behavior/animal.ts';
import { attack, chase, giveUp, strike } from '../ai/behavior/fight.ts';
import { follow, lookOut } from '../ai/behavior/look.ts';
import { stroll, swim, walkOut } from '../ai/behavior/walk.ts';
import { born, think } from './hoglin.ts';

const S = state(() => ({ /** может ли двигаться; проснулся */ can: true, active: false, /** ещё дёргается от удара; умирает вместе с сердцем */ shake: 0, torn: false, /** сколько проверок подряд игрок внутри него */ inside: 0, /** ближний игрок, даже за стеной (NEAREST_PLAYERS) */ who: null as Ent | null }));
const say = (b: Brain, what: string) => b.env.sound(b.e, 'entity.creaking.' + what, 1, tone(b.e, b.rnd));
/** PlayerSensor: ещё и тот, кого не видно */
const crowd = (b: Brain): Sensor => { const q = prey(b); return { rate: 20, run: () => { q.run(); const p = b.env.player(); S(b).who = p && b.far(p) < b.range * b.range ? p : null; } }; };
/** isLookingAtMe: игрок смотрит в его сторону (до 60°), и глаза, ноги или середину ничто не закрывает */
export function watched(b: Brain, p: Ent) {
  const g = b.env.gaze(); if (!g) return false; const R = f32(Math.PI / 180), a = f32(g[1] * R), c = f32(-f32(g[0]) * R), k = mcos(a), v = [f32(msin(c) * k), -msin(a), f32(mcos(c) * k)], { e } = b, o = [p.x, b.eyesOf(p), p.z], eye = e.y + b.eye, n = Math.hypot(v[0], v[1], v[2]);
  return [eye, e.y + .5, (eye + e.y) / 2].some(y => { const d = [e.x - o[0], y - o[1], e.z - o[2]], l = Math.hypot(d[0], d[1], d[2]); return (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / l / n > .5 && l <= 128 && !b.env.blocked(o, [e.x, y, e.z]); });
}
const calm = (b: Brain) => { mindOf(b).forget('target'); say(b, 'deactivate'); S(b).active = false; };
/** checkCanMove */
function free(b: Brain) {
  const s = S(b), p = s.who && b.env.player(); if (!mindOf(b)) return true; if (!p) { if (s.active) calm(b); return true; }
  if (b.env.safe()) { if (s.active) calm(b); return true; } if (!watched(b, p)) return true; if (s.active) return false;
  if (b.far(p) < 144) { mindOf(b).set('target', p); say(b, 'activate'); s.active = true; return false; } return true;
}
function plan(b: Brain): Plan {
  const can = () => S(b).can;
  return {
    sensors: [living(b), crowd(b)], needs: { fight: 'target' }, day: [[0, 'idle']], first: [['fight', ['target']], ['idle', []]],
    acts: [
      ['core', [[0, when(can, swim(b))], [1, lookOut(b)], [2, walkOut(b)]]],
      ['idle', [[10, when(() => S(b).active, attack(b, () => mindOf(b).get('prey')))], [11, glance(b, 8, [30, 60], () => true)], [12, gate(b, [], [[stroll(b, .3), 2], [follow(b, .3, 3), 2], [nothing(b, 30, 60), 1]])]]],
      ['fight', [[10, chase(b, 1)], [11, strike(b, 40, can, o => b.env.strike(b.e, o))], [12, giveUp(b, () => !mindOf(b).has('prey'))]]],
    ],
  };
}
const start = born(plan)!;
/** зажат ли в нём игрок пять проверок подряд (playerIsStuckInYou) */
export function stuck(b: Brain) { const s = S(b), p = s.who && b.env.player(), a = box(b.e), y = p ? p.y + b.env.eye() : 0; if (!p || !(p.x >= a[0] && p.x < a[3] && y >= a[1] && y < a[4] && p.z >= a[2] && p.z < a[5])) { s.inside = 0; return false; } return ++s.inside > 4; }
/** tearDown: рассыпался щепками */
export function crumble(w: Mobs, e: Mob) { w.env.dig(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z), 'minecraft:pale_oak_wood[axis=y]'); w.env.dig(Math.floor(e.x), Math.floor(e.y + 1.35), Math.floor(e.z), 'minecraft:pale_oak_wood[axis=y]'); say(w.brain(e), 'death'); w.remove(e); }
/** creakingDeathEffects: сердце сломали */
export function twitch(w: Mobs, e: Mob) { const b = w.brain(e); say(b, 'twitch'); S(b).torn = true; e.hp = 0; e.dead = 0; w.changed.add(e); }
/** setTransient: родился у сердца */
export function bind(w: Mobs, e: Mob, heart: number[]) { const b = w.brain(e); e.heart = heart; heartbound(b); start(w, e, b); say(b, 'ambient'); say(b, 'spawn'); }
const heartbound = (b: Brain) => { b.malus = { [PT.DAMAGE]: 8, [PT.SNOW]: 8, [PT.LAVA]: 8, [PT.FIRE]: 0, [PT.NEAR_FIRE]: 0 }; };

export const creaking: Kind = {
  ...monster, w: f32(.9), h: f32(2.7), eye: f32(2.3), hp: 1, speed: f32(.4), hit: 3, swing: 'creaking.attack', range: 32, step: 1.0625, swims: true, xp: 0, loot: [], value: () => 0,
  goals: b => { if (b.e.heart) heartbound(b); const go = b.navigate.bind(b); b.navigate = () => { if (S(b).can) go(); }; },
  begin: (w, e, b) => { if (e.heart) { e.fire = 0; if (e.hp > 0 && w.env.heart(e.heart)?.holds(e.id) !== true) e.hp = 0; } return start(w, e, b); },
  wake: (_w, e, b) => { const s = S(b); if (s.shake > 0) s.shake--; const can = free(b); if (can !== s.can) { if (can) say(b, 'unfreeze'); else { b.path = null; b.xxa = b.yya = 0; b.setSpeed(0); e.vx = e.vy = e.vz = 0; say(b, 'freeze'); } } s.can = can; },
  think: b => { const m = think(b); if (S(b).can) m.choose(); else m.begin('idle'); }, rooted: b => !S(b).can,
  steer: b => { if (S(b).can) b.steer(); }, heads: b => S(b).can ? undefined : 'still', springs: b => { if (S(b).can) { b.jumping = b.jump; b.jump = false; } else b.jumping = false; }, turn: b => { if (S(b).can) b.turnBody(); },
  hurt: (e, by, b, harm) => {
    if (!e.heart) return harm(); const s = S(b); if (s.shake > 0 || e.hp <= 0 || !(by.player || by.by !== undefined || by.shot)) return false; s.shake = 8; const h = b.env.heart(e.heart);
    if (h?.holds(e.id)) { if (by.player) h.struck(); e.voice = -80; say(b, 'sway'); } return true;
  },
  dying: (w, e, b) => { if (!S(b).torn) return false; if (++e.dead > 45) crumble(w, e); return true; }, stands: b => S(b).torn,
  tread: (w, e) => w.env.sound(e, 'entity.creaking.step', .15, 1), sound: (_e, b, what) => what === 'ambient' && S(b).active ? '' : 'creaking.' + what,
  act: (_e, b) => { const s = S(b); return (s.shake > 0 ? 64 : 0) | (s.can ? 128 : 0) | (s.active ? 256 : 0) | (s.torn ? 512 : 0); },
};
