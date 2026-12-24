// Скелет (AbstractSkeleton) и родня: зимогор (Stray), болотник (Bogged), иссушённый (Parched), скелет-иссушитель (WitherSkeleton) — с каменным мечом
import { drop, monster, type Kind } from '../mob.ts';
import { LOOK, MOVE, foot, state, type Brain } from '../ai/brain.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { avoid, nearest, stroll } from '../ai/goal/move.ts';
import { melee } from '../ai/goal/attack.ts';
import { PT } from '../ai/path.ts';
import { avenge, nobody, player, prey } from '../ai/goal/target.ts';

const S = state(() => ({ /** сколько тиков натягивает лук, −1 — нет */ pull: -1 }));

/** RestrictSunGoal: днём из тени на солнце не выходит */
const stayInShade = (b: Brain, prio: number) => b.goal(prio, 0, { can: () => !b.env.night(), go: () => !b.env.night(), start: () => { b.shade = true; }, stop: () => { b.shade = false; } });
/** FleeSunGoal: горит — ищет тень */
function fleeSun(b: Brain, prio: number) {
  const { e, env, rnd: r } = b; let to: number[] | null = null;
  b.goal(prio, MOVE, {
    can: () => {
      to = null; if (b.enemy() || env.night() || !((e.fire ?? 0) > 0)) return false; const c = foot(e); if (!env.sky(c[0], c[1], c[2])) return false;
      for (let i = 0; i < 10; i++) { const x = c[0] + r.int(20) - 10, y = c[1] + r.int(6) - 3, z = c[2] + r.int(20) - 10; if (!env.sky(x, y, z) && b.value(x, y, z) < 0) { to = [x, y, z]; return true; } }
      return false;
    },
    go: () => !b.done(), start: () => { b.moveTo(to!, 1); },
  });
}
/** RangedBowAttackGoal: ближе 15 блоков кружит и стреляет; rest — перерыв между выстрелами (сложная, остальные) */
function bow(b: Brain, prio: number, rest: [number, number]) {
  const { e, env, rnd: r } = b, s = S(b), R2 = 225; let wait = -1, seen = 0, cw = false, back = false, st = -1;
  b.goal(prio, MOVE | LOOK, {
    every: true, can: () => !!b.enemy(), go: () => !!b.enemy() || !b.done(), start: () => { b.angry = true; }, stop: () => { b.angry = false; seen = 0; wait = -1; s.pull = -1; },
    tick: () => {
      const t = b.enemy(); if (!t) return; const d = b.far(t), see = b.see(t); if (see !== seen > 0) seen = 0; if (see) seen++; else seen--;
      if (!(d > R2) && seen >= 20) { b.path = null; st++; } else { b.moveToward(foot(t), 1); st = -1; }
      if (st >= 20) { if (r.float() < .3) cw = !cw; if (r.float() < .3) back = !back; st = 0; }
      if (st > -1) { if (d > R2 * .75) back = false; else if (d < R2 * .25) back = true; b.op = 'strafe'; b.side = [back ? -.5 : .5, cw ? .5 : -.5]; b.face(t, 30); } else b.watch(t, 30, 30);
      if (s.pull >= 0) { if (!see && seen < -60) s.pull = -1; else if (see && s.pull >= 20) { s.pull = -1; env.shoot(e, t); wait = rest[env.diff() === 3 ? 0 : 1]; } }
      else if (--wait <= 0 && seen >= -60) s.pull = 0;
    },
  });
}
const bony = (arm: (b: Brain) => void, foes?: (b: Brain) => void) => (b: Brain) => {
  foes?.(b); stayInShade(b, 2); fleeSun(b, 3); avoid(b, 3, 6, 1, 1.2, nearest(b, /^wolf$/, 6)); stroll(b, 5); watch(b, 6, 8); idle(b, 6); arm(b);
  avenge(b, 1); player(b, 2); prey(b, 3, /^iron_golem$/); nobody(b, 3);
};
const archer = (rest: [number, number]) => bony(b => bow(b, 4, rest));
const bones = [drop('arrow', 0, 2), drop('bone', 0, 2)], tipped = (potion: string) => [...bones, drop('tipped_arrow#' + potion, 0, 1, { player: true })];

export const skeleton: Kind = {
  ...monster, w: .6, h: 1.99, eye: 1.74, hp: 20, swims: false, gills: true, undead: true, speed: .25, loot: bones, goals: archer([20, 40]),
  wake: (_w, _e, b) => { const s = S(b); if (s.pull >= 0) s.pull++; }, act: (_e, b) => S(b).pull >= 0 ? 4 : 0,
};
export const stray: Kind = { ...skeleton, bane: { id: 'slowness', ticks: [600, 600, 600, 600] }, loot: tipped('slowness') };
export const bogged: Kind = {
  ...skeleton, hp: 16, goals: archer([50, 70]), bane: { id: 'poison', ticks: [100, 100, 100, 100] }, loot: tipped('poison'),
  use: (w, e, item) => { // грибы с болотника можно состричь
    if (item !== 'shears' || e.shorn) return; w.env.sound(e, 'entity.bogged.shear', 1, 1);
    for (let i = 0; i < 2; i++) w.env.drop(e, e.tall!, w.env.random() < .5 ? 'brown_mushroom' : 'red_mushroom', 1); e.shorn = true; return 'shear';
  },
};
export const parched: Kind = { ...skeleton, hp: 16, undead: false, goals: archer([50, 70]), bane: { id: 'weakness', ticks: [600, 600, 600, 600] }, loot: tipped('weakness') };
/** ponytail: иссушение получает только игрок — у мобов эффектов пока нет; на пиглинов охотиться не на кого */
export const wither_skeleton: Kind = {
  ...monster, w: .7, h: 2.4, eye: 2.1, hp: 20, swims: false, gills: true, fireproof: true, speed: .25, hit: 8, bane: { id: 'wither', ticks: [200, 200, 200, 200] }, malus: { [PT.LAVA]: 8 },
  goals: bony(b => melee(b, 4, { speed: 1.2 }), b => nobody(b, 3)), loot: [drop('coal', -1, 1), drop('bone', 0, 2), drop('wither_skeleton_skull', 1, 1, { player: true, chance: .025 })],
};
