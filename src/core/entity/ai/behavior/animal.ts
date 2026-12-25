// Поведения животных с памятью (Brain): испуг, пара, корм в руке, детёныш за взрослым, взгляд, отсчёты
import { f32, type Ent } from '../../base.ts';
import type { Mob } from '../../mob.ts';
import type { Brain } from '../brain.ts';
import { lasting, mindOf, now, onCell, onEnt, once, paceOf, type Act, type Pace } from '../mind.ts';
import { together } from './look.ts';

/** UniformInt.sample: от a до b включительно */
export const between = (b: Brain, [lo, hi]: readonly number[]) => mindOf(b).lvl.int(hi - lo + 1) + lo;

/** AnimalPanic: ранили — 5–6 секунд бегает. ponytail: горит — воду не ищет, как и PanicGoal у нас */
export function panic(b: Brain, speed: number): Act {
  return lasting(b, [], {
    min: 100, max: 120, can: () => { const m = mindOf(b); return m.has('hurt') || m.has('panic'); }, keep: () => true,
    start: () => { const m = mindOf(b); m.set('panic', true); b.panicking = true; m.forget('walk'); b.path = null; }, stop: () => { mindOf(b).forget('panic'); b.panicking = false; },
    tick: () => { if (!b.done()) return; const p = b.land(5, 4); if (p) mindOf(b).set('walk', { to: onCell(p), speed, near: 0 }); },
  });
}
/** CountDownCooldownTicks */
export function countdown(b: Brain, key: 'temptCd' | 'jumpCd' | 'ramCd' | 'gazeCd' | 'noteCd' | 'grabCd' | 'haulCd' | 'chargeCd' | 'foeCd'): Act {
  return lasting(b, [key], { endless: true, keep: () => (mindOf(b).get(key) ?? 0) > 0, tick: () => { const m = mindOf(b); m.set(key, m.get(key)! - 1); }, stop: () => mindOf(b).forget(key) });
}
/** SetEntityLookTargetSometimes: на игрока (who — на кого) ближе dist — раз в столько-то тиков */
export function glance(b: Brain, dist: number, every: readonly number[], who: (o: Ent) => boolean = o => o.kind === 'player'): Act {
  let left = 0;
  return once(b, ['!look', 'seen'], (_t, m) => {
    const o = m.get('seen')!.first(o => who(o) && b.far(now(b, o) ?? o) <= dist * dist); if (!o) return false;
    if (left === 0) { left = between(b, every) - 1; return false; } if (--left !== 0) return false; m.set('look', onEnt(b, o)); return true;
  });
}
/** AnimalMakeLove: влюблённые сходятся и через 3–5 секунд рядом — детёныш */
export function court(b: Brain, speed = 1, near = 2, /** может ли эта пара (canMate) */ may: (o: Mob) => boolean = () => true): Act {
  const { e, env } = b; let birth = 0; const fits = (o: Ent) => (o as Mob).type === e.type && o !== e && e.love > 0 && (o as Mob).love > 0 && may(o as Mob);
  return lasting(b, ['seen', '!breed', '!panic'], {
    min: 110, can: () => e.love > 0 && !!mate(),
    start: t => { const o = mate()!; mindOf(b).set('breed', o); mindOf(env.mind(o))?.set('breed', b.e); together(b, o, speed, near); birth = t + 60 + b.rnd.int(50); },
    keep: t => { const m = mindOf(b), o = m.get('breed') as Mob | undefined; return !!o && o.type === e.type && o.hp > 0 && !o.removed && fits(o) && !!m.get('seen')?.has(o) && t <= birth && !b.panicking && !env.panics(o); },
    tick: t => { const o = mindOf(b).get('breed') as Mob; together(b, o, speed, near); if (b.far(o) < 9 && t >= birth) { env.birth(e, o); mindOf(b).forget('breed'); mindOf(env.mind(o))?.forget('breed'); } },
    stop: () => { mindOf(b).forget('breed', 'walk', 'look'); birth = 0; },
  });
  function mate() { return mindOf(b).get('seen')!.first(o => fits(o) && !env.panics(o as Mob)) as Mob | undefined; }
}
/** FollowTemptation: за едой в руке; убрали — 5 секунд не реагирует */
export function tempted(b: Brain, speed: Pace, /** насколько близко подойти */ close = () => 2.5, /** к лицу (lookInTheEyes) */ eyes = false): Act {
  return lasting(b, ['!temptCd', 'tempt', '!breed', '!panic'], {
    endless: true, keep: () => mindOf(b).met(['tempt', '!breed', '!panic']), stop: () => { const m = mindOf(b); m.set('temptCd', 100); m.forget('walk', 'look'); },
    tick: () => { const m = mindOf(b), p = m.get('tempt')!; m.set('look', onEnt(b, p)); if (b.far(now(b, p) ?? p) < close() ** 2) m.forget('walk'); else m.set('walk', { to: onEnt(b, p, eyes, eyes), speed: paceOf(speed), near: 2 }); },
  });
}
/** BabyFollowAdult: взрослый дальше lo, но не дальше hi + 1 */
export const followAdult = (b: Brain, [lo, hi]: readonly number[], speed: Pace, /** за кем; к лицу (targetEye) */ who: 'adult' | 'guest' = 'adult', eyes = false) => once(b, [who, '!walk'], (_t, m) => {
  if (b.e.age >= 0) return false; const o = m.get(who)!, d = b.far(now(b, o) ?? o); if (!(d < (hi + 1) ** 2) || d < lo * lo) return false;
  m.set('look', onEnt(b, o, true, eyes)); m.set('walk', { to: onEnt(b, o, eyes, eyes), speed: f32(paceOf(speed)), near: lo - 1 }); return true;
});
