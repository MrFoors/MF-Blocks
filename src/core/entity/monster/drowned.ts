// Утопленник (Drowned): днём прячется в воде и нападает только на тех, кто в воде; ночью выходит на берег; у одного из шестнадцати — трезубец.
// ponytail: уровня моря в мире нет — с глубины сам не всплывает (DrownedSwimUpGoal), только на берег рядом; упавшие вещи не подбирает; на наутилусе не ездит; течение сносит его, и когда он плывёт
import { f32, nm, type Ent } from '../base.ts';
import { fluidOf } from '../../world/fluid.ts';
import { info } from '../../world/game.ts';
import { drop, type Kind, type Mob } from '../mob.ts';
import { MOVE, type Brain } from '../ai/brain.ts';
import { DEG, atan2, turnTo } from '../ai/angles.ts';
import { melee, ranged } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { ramble, visit } from '../ai/goal/move.ts';
import { avenge, eggling, nobody, player, prey } from '../ai/goal/target.ts';
import { PT } from '../ai/path.ts';
import { SOAK, soak, turtleEggs, zombie } from './zombie.ts';

const water = (b: Brain, x: number, y: number, z: number) => fluidOf(b.env.get(Math.floor(x), Math.floor(y), Math.floor(z)) ?? undefined)?.t === 'water';
/** цель в воде */
const wet = (b: Brain, t: Ent) => t.kind === 'mob' ? (t as Mob).water > 0 : water(b, t.x, t.y + .2, t.z);
/** okTarget: днём — только тех, кто в воде */
const fits = (b: Brain, t: Ent | null) => !!t && (b.env.night() || wet(b, t));
/** wantsToSwim; плывёт (isSwimming) — ещё и с головой под водой */
const chases = (b: Brain) => { const t = b.enemy(); return !!t && wet(b, t); }, dives = (b: Brain) => b.e.water > 0 && SOAK(b).was && chases(b);

/** DrownedGoToWaterGoal: день — ищет воду рядом */
function toWater(b: Brain, prio: number) {
  let to: number[] | null = null;
  b.goal(prio, MOVE, {
    can: () => {
      if (b.env.night() || b.e.water > 0) return false; const c = b.cell(), r = b.rnd; to = null;
      for (let i = 0; i < 10 && !to; i++) { const x = c[0] + r.int(20) - 10, y = c[1] + 2 - r.int(8), z = c[2] + r.int(20) - 10; if (nm(b.env.get(x, y, z)) === 'water') to = [x, y, z]; } return !!to;
    }, go: () => !b.done(), start: () => { b.moveTo(to!, 1); },
  });
}
/** DrownedGoToBeachGoal: ночь — на берег */
function toBeach(b: Brain, prio: number) {
  const { env } = b, full = (x: number, y: number, z: number) => { const s = env.get(x, y, z); return !!s && !!info(s)?.collision.some(c => c[0] <= -.5 && c[2] <= -.5 && c[3] >= .5 && c[5] >= .5 && c[4] === .5); };
  visit(b, prio, { speed: 1, range: 8, high: 2, near: 1, every: 40, may: () => true, found: () => env.night() && b.e.water > 0, start: () => {}, at: () => {}, fits: (x, y, z) => !env.get(x, y + 1, z) && !env.get(x, y + 2, z) && full(x, y, z) });
}
/** DrownedMoveControl: за целью в воде — плывёт, иначе идёт по дну */
function steer(b: Brain) {
  const { e } = b; if (!(chases(b) && e.water > 0)) { if (!e.onGround) e.vy -= .008; return b.steer(); }
  if (b.enemy()!.y > e.y) e.vy += .002; if (b.op !== 'move' || b.done()) return b.setSpeed(0);
  const x = b.want[0] - e.x, y = b.want[1] - e.y, z = b.want[2] - e.z, l = Math.sqrt(x * x + y * y + z * z); e.rot = e.yaw = turnTo(e.rot, f32(f32(atan2(z, x) * DEG) - 90), 90);
  const to = f32(b.wantSpeed * b.m.speed), v = f32(b.speed + f32(f32(.125) * f32(to - b.speed))); b.setSpeed(v); e.vx += v * x * .005; e.vy += v * (y / l) * .1; e.vz += v * z * .005;
}
export const drowned: Kind = {
  ...zombie, baby: [.49, .98, .775], step: 1, nav: 'amphi', malus: { [PT.WATER]: 0 }, dives, sinks: () => false, steer, lands: (b, x, y, z) => !!b.env.get(x, y - 1, z),
  loot: [drop('rotten_flesh', 0, 2), drop('copper_ingot', 1, 1, { player: true, chance: .11 })],
  begin: soak, tick: undefined,
  goals: b => {
    const e = b.e; turtleEggs(b, 4); watch(b, 8, 8); idle(b, 8); toWater(b, 1);
    ranged(b, 2, 1, 40, 10, { may: () => e.carry === 'trident', begin: () => { b.angry = true; }, over: () => { b.angry = false; } }); melee(b, 2, { arms: true, holds: () => fits(b, b.enemy()) }); toBeach(b, 5); ramble(b, 7);
    avenge(b, 1, true, undefined, /^drowned$/); player(b, 2, undefined, () => fits(b, b.env.player())); prey(b, 3, /^villager$/, false); prey(b, 3, /^iron_golem$/); nobody(b, 3); eggling(b, 5); // nobody — аксолотли: их пока нет
  },
  throws: (w, e, t, b) => { w.env.hurl(e, t); w.env.sound(e, 'entity.drowned.shoot', 1, f32(1 / f32(f32(b.rnd.float() * f32(.4)) + f32(.8)))); },
  hatch: (w, e, x, y, z) => { zombie.hatch!(w, e, x, y, z); const R = w.env.random; if (R() > .9) e.carry = R() * 16 < 10 ? 'trident' : 'fishing_rod'; if (R() < .03) (e.mem ??= {}).shell = true; },
  dies: (w, e) => { if (e.mem?.shell) w.env.drop(e, 0, 'nautilus_shell', 1); if (e.carry && w.env.time() - (e.byPlayer ?? -1e9) < 100 && w.env.random() < .085) w.env.drop(e, 0, e.carry, 1); }, // ponytail: выпавшее — целое, в игре — потрёпанное
  sound: (e, _b, what) => `drowned.${what}${e.water > 0 ? '_water' : ''}`, coat: e => [e.carry ?? '', e.mem?.shell ? 'nautilus_shell' : ''].join(':').replace(/^:$/, ''), act: (_e, b) => dives(b) ? 512 : 0,
};
