// Цели взгляда: на игрока и по сторонам
import { f32 } from '../../base.ts';
import { LOOK, MOVE, dist2, type Brain } from '../brain.ts';
import type { Mob } from '../../mob.ts';

/** LookAtPlayerGoal: игрок ближе range — иногда смотрит на него 2–4 секунды */
export function watch(b: Brain, prio: number, range: number, may: () => boolean = () => true, odds = f32(.02), /** только по горизонтали */ flat = false, /** InteractGoal — ещё и стоит */ flags = LOOK) {
  let t = 0; const near = () => { const p = b.env.player(); return p && b.far(p) <= range * range ? p : null; };
  b.goal(prio, flags, {
    can: () => { if (b.rnd.float() >= odds) return false; const p = b.e.rider ? null : near(); return !!p && !b.env.blocked([b.e.x, b.e.y + b.eye, b.e.z], [p.x, p.y + b.env.eye(), p.z]) && may(); },
    go: () => !!near() && t > 0 && may(), start: () => { t = Math.ceil((40 + b.rnd.int(40)) / 2); }, tick: () => { const p = b.env.player(); if (p) { if (flat) b.lookAt(p.x, b.e.y + b.eye, p.z); else b.watch(p); t--; } },
  });
}

/** то же, но на мобов */
export function watchMob(b: Brain, prio: number, range: number, type: RegExp, odds: number) {
  const { e, env, rnd: r } = b, high = (o: Mob) => dist2(o, e.x, e.y + b.eye, e.z); let t = 0, who: Mob | null = null;
  b.goal(prio, LOOK, {
    can: () => { if (r.float() >= odds) return false; who = null; for (const o of env.kin(e, range, 3, type)) if (o !== e && o.hp > 0 && b.far(o) <= range * range && b.see(o) && (!who || high(o) < high(who))) who = o; return !!who; },
    go: () => who!.hp > 0 && b.far(who!) <= range * range && t > 0, start: () => { t = Math.ceil((40 + r.int(40)) / 2); }, tick: () => { if (who!.hp > 0) { b.watch(who!); t--; } },
  });
}

/** RandomLookAroundGoal: смотрит по сторонам */
export function idle(b: Brain, prio: number) {
  const { e, rnd: r } = b; let t = 0, x = 0, z = 0;
  b.goal(prio, MOVE | LOOK, {
    every: true, can: () => r.float() < f32(.02), go: () => t >= 0,
    start: () => { const a = Math.PI * 2 * r.double(); x = Math.cos(a); z = Math.sin(a); t = 20 + r.int(20); }, tick: () => { t--; b.lookAt(e.x + x, e.y + b.eye, e.z + z); },
  });
}
