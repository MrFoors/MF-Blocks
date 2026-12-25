// Цели нападения: догнать и ударить, прыгнуть на цель
import { dims, f32, type Ent } from '../../base.ts';
import { JUMP, LOOK, MOVE, dist2, foot, type Brain } from '../brain.ts';
import type { Path } from '../path.ts';

/** MeleeAttackGoal: always — идёт, даже если не видит; quit — сейчас бросает цель; arms — руки поднимает не сразу (ZombieAttackGoal); strikes — бьёт ли (крипер только подходит); speed — как быстро; lunge — бьёт по-своему: получает, сколько ждать до удара, отдаёт новое; over — бросил */
export function melee(b: Brain, prio: number, o: { always?: boolean, quit?: () => boolean, arms?: boolean, strikes?: boolean, speed?: number, lunge?: (t: Ent, wait: number) => number, over?: () => void, /** можно ли начать; не бросить ли; начал */ may?: () => boolean, holds?: () => boolean, begin?: () => void } = {}) {
  const { env, rnd: r } = b; let last = -1e9, path: Path | null = null, at = [0, 0, 0], again = 0, hit = 0, raised = 0; const fast = o.speed ?? 1;
  b.goal(prio, MOVE | LOOK, {
    every: true,
    can: () => { if (o.may && !o.may()) return false; const time = env.time(); if (time - last < 20) return false; last = time; const t = b.enemy(); if (!t) return false; path = b.create(foot(t), 0); return (!!path || b.near(t)) && (o.holds?.() ?? true); },
    go: () => { if (o.quit?.()) { b.foe = null; return false; } return !!b.enemy() && (o.always ? b.atHome(foot(b.enemy()!)) : !b.done()) && (o.holds?.() ?? true); },
    start: () => { o.begin?.(); b.walkOn(path, fast); b.angry = true; again = hit = raised = 0; }, stop: () => { b.angry = false; b.path = null; o.over?.(); },
    tick: () => {
      const t = b.enemy();
      if (t) {
        b.watch(t, 30, 30); again = Math.max(again - 1, 0);
        if ((o.always || b.see(t)) && again <= 0 && (!at[0] && !at[1] && !at[2] || dist2(t, at[0], at[1], at[2]) >= 1 || r.float() < f32(.05))) { // путь заново — не каждый тик, а чем дальше, тем реже
          at = [t.x, t.y, t.z]; again = 4 + r.int(7); const d = b.far(t); if (d > 1024) again += 10; else if (d > 256) again += 5; if (!b.moveToward(foot(t), fast, 0)) again += 15;
        }
        hit = Math.max(hit - 1, 0); if (o.lunge) hit = o.lunge(t, hit); else if (hit <= 0 && b.near(t) && b.see(t)) { hit = 20; b.swings++; if (o.strikes !== false) env.strike(b.e, t); }
      }
      if (o.arms) { raised++; b.angry = raised >= 5 && hit < 10; }
    },
  });
}

/** LeapAtTargetGoal: с 2–4 блоков прыгает на цель */
export function leap(b: Brain, prio: number, up = f32(.4)) {
  const { e } = b;
  b.goal(prio, JUMP | MOVE, {
    can: () => { const t = b.enemy(); if (!t) return false; const d = b.far(t); return !(d < 4 || d > 16) && e.onGround && b.rnd.int(3) === 0; }, go: () => !e.onGround,
    start: () => { const t = b.enemy()!; let x = t.x - e.x, z = t.z - e.z; const l = x * x + z * z; if (l > 1e-7) { const k = Math.sqrt(l); x = x / k * .4 + e.vx * .2; z = z / k * .4 + e.vz * .2; } e.vx = x; e.vy = up; e.vz = z; },
  });
}

/** OcelotAttackGoal: крадётся, вблизи бросается бегом (кошка и оцелот) */
export function pounce(b: Brain, prio: number) {
  const { e, env } = b; let t: Ent | null = null, wait = 0; const can = () => { const q = b.enemy(); if (q) t = q; return !!q; };
  b.goal(prio, MOVE | LOOK, {
    every: true, can, go: () => !t!.removed && !((t as { hp?: number }).hp! <= 0) && !(b.far(t!) > 225) && (!b.done() || can()), stop: () => { t = null; b.path = null; },
    tick: () => { b.watch(t!, 30, 30); const r = f32(f32(dims(e)[0] * 2) * 2), d = b.far(t!), near = f32(r * r); b.moveToward(foot(t!), d > near && d < 16 ? 1.33 : d < 225 ? .6 : .8); wait = Math.max(wait - 1, 0); if (!(d > near) && wait <= 0) { wait = 20; env.strike(e, t!); } },
  });
}
/** MoveTowardsTargetGoal: цель далеко — идёт примерно в её сторону */
export function chase(b: Brain, prio: number, speed: number, within: number) {
  let t: Ent | null = null, to: number[] | null = null;
  b.goal(prio, MOVE, { can: () => { t = b.enemy(); return !!t && b.far(t) <= within * within && !!(to = b.toward(t.x - b.e.x, t.z - b.e.z, 16, 7)); }, go: () => !b.done() && !!b.enemy(t!.id) && b.far(t!) < within * within, start: () => { b.moveTo(to!, speed); }, stop: () => { t = null; } });
}
/** RangedAttackGoal: ближе radius — стоит и бросает раз в every тиков */
export function ranged(b: Brain, prio: number, speed: number, every: number, radius: number, o: { may?: () => boolean, begin?: () => void, over?: () => void } = {}) {
  let t: Ent | null = null, wait = -1, seen = 0; const can = () => { const e = b.enemy(); if (e) t = e; return !!e && (o.may?.() ?? true); };
  b.goal(prio, MOVE | LOOK, {
    every: true, can, start: o.begin, go: () => can() || !!t && !t.removed && !((t as { hp?: number }).hp! <= 0) && !b.done(), stop: () => { t = null; seen = 0; wait = -1; o.over?.(); },
    tick: () => {
      if (t!.kind === 'player') t = b.env.player() ?? t; const d = b.far(t!), see = b.see(t!); seen = see ? seen + 1 : 0; if (!(d > radius * radius) && seen >= 5) b.path = null; else b.moveToward(foot(t!), speed); b.watch(t!, 30, 30);
      if (--wait === 0) { if (!see) return; b.env.throwAt(b.e, t!); wait = every; } else if (wait < 0) wait = every;
    },
  });
}
