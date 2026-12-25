// Выбор цели (targetSelector): кто ударил, игрок, добыча
import { dist2, foot, type Brain } from '../brain.ts';
import type { Mob } from '../../mob.ts';

export type Memo = { /** тиков не видно, сколько можно */ un: number, lim: number, id: number | null };
/** TargetGoal.canContinueToUse: далеко или давно не видно — бросает */
export function keep(b: Brain, st: Memo, must = true, range = b.range) {
  const t = b.enemy() ?? b.enemy(st.id); if (!t || b.far(t) > range * range) return false;
  if (!must || b.see(t)) st.un = 0; else if (++st.un > st.lim) return false; b.foe = t.id; return true;
}

/** HurtByTargetGoal: кто ударил — тот и цель; alert — зовёт соседей своего вида; friend — чьи удары прощает; quit — сейчас бросает; meek — детёныш: зовёт взрослых, а сам не дерётся */
export function avenge(b: Brain, prio: number, alert = false, meek: () => boolean = () => false, friend?: RegExp, quit?: () => boolean) {
  const st: Memo = { un: 0, lim: 150, id: null }; let at = 0;
  b.hunt(prio, {
    can: () => { const h = b.hurtBy; return !!h && h.at !== at && !!b.enemy(h.id) && b.atHome(foot(b.enemy(h.id)!)) && !(friend && friend.test((b.enemy(h.id) as Mob).type)); }, go: () => !quit?.() && keep(b, st), stop: () => { b.foe = st.id = null; },
    start: () => { const h = b.hurtBy!; b.foe = st.id = h.id; at = h.at; st.un = 0; if (alert || meek()) b.env.alert(b.e, h.id, b.range, meek()); if (meek()) b.foe = st.id = null; },
  });
}

/** NearestAttackableTargetGoal<Player>; calm — сейчас не нападает; mad — нападает только на того, на кого зол. Присел — заметен на 20 % ближе (по высоте глаз) */
export function player(b: Brain, prio: number, calm: () => boolean = () => false, mad: () => boolean = () => true, lim = 30, /** не бросить ли */ holds: () => boolean = () => true) {
  const st: Memo = { un: 0, lim, id: null };
  b.hunt(prio, {
    can: () => {
      if (calm() || b.rnd.int(5) !== 0 || b.env.safe() || !mad()) return false; const p = b.env.player(); if (!p || b.e.tame) return false;
      const h = b.env.eye(), d = Math.max(b.range * (h > 1 && h < 1.5 ? .8 : 1) * b.env.veil(), 2); return b.far(p) <= d * d && b.see(p);
    },
    go: () => holds() && keep(b, st), start: () => { b.foe = -1; st.un = 0; }, stop: () => { b.foe = null; },
  });
}

/** кого ещё нет (жители, големы, черепахи): ищет впустую, но случайное тратит, как в игре */
export const nobody = (b: Brain, prio: number, calm: () => boolean = () => false) => b.hunt(prio, { can: () => { if (!calm()) b.rnd.int(5); return false; }, go: () => false });

/** ближайший (от глаз) моб вида, которого видно */
export function find(b: Brain, type: RegExp, fits: (o: Mob) => boolean = () => true, range = b.range) {
  const { e } = b, d = (o: Mob) => dist2(o, e.x, e.y + b.eye, e.z); let t: Mob | null = null;
  for (const o of b.env.kin(e, range, range, type)) if (o.hp > 0 && !o.limp && fits(o) && !b.m.spares?.(e, o.id, o) && b.far(o) <= (o.fx?.has('invisibility') ? Math.max(range * .07, 2) : range) ** 2 && b.see(o) && (!t || d(o) < d(t))) t = o; return t;
}
/** NearestAttackableTargetGoal: на мобов вида; must — бросает, если давно не видно */
export function prey(b: Brain, prio: number, type: RegExp, must = true, odds = 5, calm: () => boolean = () => false, fits?: (o: Mob) => boolean, range?: number) {
  const st: Memo = { un: 0, lim: 30, id: null }; let t: Mob | null = null;
  b.hunt(prio, { can: () => !calm() && b.rnd.int(odds) === 0 && !!(t = find(b, type, fits, range)), go: () => keep(b, st, must, range), start: () => { b.foe = t!.id; st.un = 0; }, stop: () => { b.foe = null; } });
}
/** черепашонок на суше (Turtle.BABY_ON_LAND_SELECTOR) */
export const eggling = (b: Brain, prio: number, must = true) => prey(b, prio, /^turtle$/, must, 5, undefined, hatchling);
export const hatchling = (o: Mob) => o.age < 0 && !(o.water > 0);
/** NonTameRandomTargetGoal: охотится, пока не приручён */
export function wildPrey(b: Brain, prio: number, type: RegExp, fits?: (o: Mob) => boolean) {
  let t: Mob | null = null;
  b.hunt(prio, {
    can: () => !b.e.tame && b.rnd.int(5) === 0 && !!(t = find(b, type, fits)), go: () => !!t && t.hp > 0 && !t.removed && b.far(t) <= b.range * b.range && b.see(t),
    start: () => { b.foe = t!.id; }, stop: () => { b.foe = null; },
  });
}
