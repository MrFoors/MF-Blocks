// Цели животных: разведение, корм в руке игрока, детёныш за взрослым
import { LOOK, MOVE, dist2, foot, type Brain } from '../brain.ts';
import type { Mob } from '../../mob.ts';

/** BreedGoal: влюблённые идут друг к другу и смотрят; через 3 секунды рядом — детёныш */
export function breed(b: Brain, prio: number, speed = 1, fit: (o: Mob) => boolean = () => true, ready: () => boolean = () => true, type?: RegExp, start?: (mate: Mob) => void, /** вместо детёныша (черепаха — яйца) */ born: (mate: Mob) => void = mate => b.env.birth(b.e, mate)) {
  const { e, env } = b; let mate: Mob | null = null, t = 0;
  b.goal(prio, MOVE | LOOK, {
    can: () => {
      if (e.love <= 0 || !ready()) return false; mate = null; let d = Infinity;
      for (const o of env.kin(e, 8, 8, type)) if (o !== e && o.hp > 0 && b.far(o) <= 64 && o.love > 0 && fit(o) && !env.panics(o) && b.far(o) < d) { mate = o; d = b.far(o); }
      return !!mate;
    },
    go: () => mate!.hp > 0 && !mate!.removed && mate!.love > 0 && t < 60, start: () => start?.(mate!), stop: () => { mate = null; t = 0; },
    tick: () => { b.watch(mate!, 10); b.moveToward(foot(mate!), speed); if (++t >= 30 && b.far(mate!) < 9) born(mate!); },
  });
}

/** TemptGoal: видит еду ближе 10 блоков — идёт; убрали — 5 секунд не реагирует. shy — ближе 6 блоков пугается, если игрок шевельнулся или повернулся; on — начал и бросил идти */
export function tempt(b: Brain, prio: number, speed: number, food = b.m.food!, shy?: () => boolean, on?: (v: boolean) => void) {
  let calm = 0, at = [0, 0, 0], rot = [0, 0]; const near = () => { if (calm > 0) { calm--; return false; } const p = b.env.player(); return !!p && b.far(p) <= 100 && b.env.hold().some(h => food.test(h)); };
  b.goal(prio, MOVE | LOOK, {
    can: near, stop: () => { b.path = null; calm = 50; on?.(false); }, start: () => { const p = b.env.player(); if (p) at = [p.x, p.y, p.z]; on?.(true); },
    go: () => {
      if (shy?.()) { const p = b.env.player(); if (!p) return false; const g = b.env.gaze() ?? rot; if (b.far(p) >= 36) at = [p.x, p.y, p.z]; else if (dist2(p, at[0], at[1], at[2]) > .010000000000000002 || Math.abs(g[1] - rot[1]) > 5 || Math.abs(g[0] - rot[0]) > 5) return false; rot = [...g]; }
      return near();
    },
    tick: () => { const p = b.env.player(); if (!p) return; b.watch(p, 95); if (b.far(p) < 6.25) b.path = null; else b.moveToward(foot(p), speed); },
  });
}

/** FollowParentGoal: детёныш дальше 3 блоков от взрослого — за ним */
export function followParent(b: Brain, prio: number, speed: number, may: () => boolean = () => true, start?: () => void) {
  const { e, env } = b; let mum: Mob | null = null, t = 0;
  b.goal(prio, 0, {
    can: () => { if (!may() || e.age >= 0) return false; mum = null; let d = Infinity; for (const o of env.kin(e, 8, 4)) if (o.age >= 0 && !(b.far(o) > d)) { d = b.far(o); mum = o; } return !!mum && d >= 9; },
    go: () => may() && e.age < 0 && mum!.hp > 0 && !mum!.removed && b.far(mum!) >= 9 && b.far(mum!) <= 256,
    start: () => { start?.(); t = 0; }, stop: () => { mum = null; }, tick: () => { if (--t <= 0) { t = 5; b.moveToward(foot(mum!), speed); } },
  });
}
