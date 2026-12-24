// Страйдер (Strider): ходит по лаве, как по полу; без лавы мёрзнет — дрожит и еле идёт; воды боится; в седле едет сам, правят удочкой с искажённым грибом.
// ponytail: зомбифицированный пиглин и маленький страйдер верхом на нём не появляются — мобы друг на друге пока не ездят
import { f32, onPos } from '../base.ts';
import { msin } from '../../mth.ts';
import { fluidOf } from '../../world/fluid.ts';
import { info } from '../../world/game.ts';
import { animal, drop, shaky, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { state, type Brain } from '../ai/brain.ts';
import { breed, followParent, tempt } from '../ai/goal/animal.ts';
import { idle, watch, watchMob } from '../ai/goal/look.ts';
import { panic, ramble, visit } from '../ai/goal/move.ts';
import { PT } from '../ai/path.ts';

const S = state(() => ({ /** манят */ lured: false, /** мёрзнет */ cold: false, /** рывок: сколько уже, сколько всего (0 — нет) */ rush: 0, long: 0 }));
const STICK = 'warped_fungus_on_a_stick', COLD = f32(.175) * (1 + f32(-.34)), hot = (s: string | null | undefined) => fluidOf(s ?? undefined)?.t === 'lava', at = (w: Mobs, e: Mob, dy = 0) => w.env.get(Math.floor(e.x), Math.floor(e.y) + dy, Math.floor(e.z));
/** getControllingPassenger: в седле и удочка в руке */
const led = (w: Mobs, e: Mob) => !!e.rider && !!e.saddle && w.env.hold().includes(STICK);

function toLava(b: Brain, prio: number) { // StriderGoToLavaGoal
  const { e, env } = b;
  visit(b, prio, { speed: 1, range: 8, high: 2, near: 1, every: 20, own: true, may: () => !(e.lava > 0), stays: () => !(e.lava > 0), start: () => { }, at: () => { },
    fits: (x, y, z) => { if (!/^minecraft:lava\b/.test(env.get(x, y, z) ?? '')) return false; const s = env.get(x, y + 1, z), i = s ? info(s) : null; return !i || i.path !== PT.BLOCKED; } });
}
function ridden(w: Mobs, e: Mob, b: Brain) { // travelRidden, ItemBasedSteering
  const r = e.rider, s = S(b); b.air = f32(.02); if (!r) return; if (r.jump !== undefined) { if (!s.long && e.saddle) { s.rush = 0; s.long = b.rnd.int(841) + 140; } r.jump = undefined; }
  if (!led(w, e) || e.hp <= 0) return; b.jumping = false; b.path = null; b.xxa = 0; b.zza = 1; e.rot = e.yaw = e.head = f32(r.yaw % 360); e.pitch = f32(r.pitch * .5);
  if (s.long && s.rush++ > s.long) s.long = 0; const k = s.long ? f32(1 + f32(f32(1.15) * msin(f32(f32(s.rush / s.long) * f32(Math.PI))))) : 1;
  b.speed = f32((e.speed ?? strider.speed) * f32(s.cold ? .35 : .55) * k); b.air = f32(b.speed * f32(.1));
}
export const strider: Kind = {
  ...animal, w: f32(.9), h: f32(1.7), eye: f32(f32(1.7) * f32(.85)), baby: [f32(.45), f32(.85), .4375], hp: 20, speed: f32(.175), swims: false, fireproof: true, wades: true, stride: .6, seat: 1.7, malus: { [PT.WATER]: -1, [PT.LAVA]: 0, [PT.NEAR_FIRE]: 0, [PT.FIRE]: 0 },
  food: /^warped_fungus$/, loot: [drop('string', 2, 5)],
  goals: b => {
    panic(b, 1.65); breed(b, 2); tempt(b, 3, 1.4, /^warped_fungus(_on_a_stick)?$/, undefined, v => { S(b).lured = v; }); toLava(b, 4); followParent(b, 5, 1); ramble(b, 7, 1, 30); watch(b, 8, 8); idle(b, 8); watchMob(b, 9, 8, /^strider$/, f32(.02));
  },
  lands: (b, x, y, z) => /^minecraft:lava\b/.test(b.env.get(x, y, z) ?? '') || undefined, value: (b, x, y, z) => hot(b.env.get(x, y, z)) ? 10 : b.e.lava > 0 ? -Infinity : 0,
  begin: (w, e, b) => {
    const s = S(b), r = b.rnd; if (s.lured && r.int(140) === 0) w.env.sound(e, 'entity.strider.happy', 1, w.pitch(e)); else if (!s.lured && b.panicking && r.int(60) === 0) w.env.sound(e, 'entity.strider.retreat', 1, w.pitch(e));
    s.cold = !(hot(at(w, e)) || hot(w.env.get(...onPos(e, f32(.2), w.env.get))) || e.lava > 0); e.speed = s.cold ? COLD : f32(.175);
  },
  live: (w, e) => { if (w.rained(e)) w.hurt(e, 1, { fall: true }); }, // isSensitiveToWater
  tick: (w, e) => { // floatStrider
    if (!(e.lava > 0)) return; if (e.y > Math.floor(e.y) + .5 - f32(1e-5) && !hot(at(w, e, 1))) e.onGround = true; else { e.vx *= .5; e.vy = e.vy * .5 + .05; e.vz *= .5; }
  },
  ridden, tread: (w, e) => { w.env.sound(e, 'entity.strider.' + (e.lava > 0 ? 'step_lava' : 'step'), 1, 1); },
  use: (w, e, item, b) => {
    if (item === 'shears' && e.saddle && !e.rider) { w.env.drop(e, 1.7, 'saddle', 1); e.saddle = false; w.env.sound(e, 'item.saddle.unequip', 1, 1); return 'shear'; }
    if (item === 'warped_fungus') return undefined; if (e.saddle && !e.rider) return 'ride'; if (item === 'saddle' && e.age >= 0 && !e.saddle) { e.saddle = true; w.env.sound(e, 'entity.strider.saddle', 1, 1); b.rnd.double(); return 'fed'; } return null;
  },
  ate: (w, e) => { w.env.sound(e, 'entity.strider.eat', 1, shaky(w.brain(e).rnd)); }, dies: (w, e) => { if (e.saddle) w.env.drop(e, 0, 'saddle', 1); e.saddle = false; }, child: () => ({}),
  sound: (_e, b, what) => what === 'ambient' && (b.panicking || S(b).lured) ? '' : 'strider.' + what,
  /** «седло», act: 64 — мёрзнет */ coat: e => ['', '', '', e.saddle ? 1 : ''].join(':'), act: (e, b) => (S(b).cold ? 64 : 0) | (e.rider ? 256 : 0),
};
