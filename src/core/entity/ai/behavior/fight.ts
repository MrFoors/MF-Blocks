// Поведения боя у мобов с памятью (Brain): напасть, догнать, ударить, бросить, присмиреть
import { type Ent } from '../../base.ts';
import { type Brain } from '../brain.ts';
import { mindOf, now, onEnt, once, type Key } from '../mind.ts';

const alive = (b: Brain) => { const o = mindOf(b).get('target'); return o ? now(b, o) : null; };
/** StartAttacking */
export const attack = (b: Brain, find: () => Ent | null | undefined) => once(b, ['!target'], (_t, m) => { const o = find(); if (!o || !b.enemy(o.id)) return false; m.set('target', o); m.forget('lost'); return true; });
/** SetWalkTargetFromAttackTargetIfTargetOutOfReach; close — достаёт ли (стрелку хватит и издали) */
export const chase = (b: Brain, speed: number | (() => number), close = (o: Ent) => b.near(o)) => once(b, ['target'], (_t, m) => {
  const o = m.get('target')!, p = now(b, o) ?? o; if (m.get('seen')?.has(o) && close(p)) m.forget('walk'); else { m.set('look', onEnt(b, o)); m.set('walk', { to: onEnt(b, o, false), speed: typeof speed === 'number' ? speed : speed(), near: 0 }); } return true;
});
/** MeleeAttack: раз в every тиков; may — кто именно (взрослый, детёныш) */
export const strike = (b: Brain, every: number, may: () => boolean, hit: (o: Ent) => void) => once(b, ['target', '!cool', 'seen'], (_t, m) => {
  if (!may()) return false; const o = m.get('target')!, p = now(b, o) ?? o; if (!b.near(p) || !m.get('seen')!.has(o)) return false;
  m.set('look', onEnt(b, o)); b.swings++; hit(p); m.setFor('cool', true, every); return true;
});
/** StopAttackingIfTargetInvalid: погиб, нельзя трогать или 10 секунд до него не дойти; also — своя причина; over — перед тем как забыть */
export const giveUp = (b: Brain, also?: (o: Ent) => boolean, over?: (o: Ent) => void) => once(b, ['target'], (t, m) => { const o = alive(b), lost = m.get('lost'); if (!o || !b.enemy(o.id) || lost !== undefined && t - lost > 200 || also?.(o)) { over?.(m.get('target')!); m.forget('target'); } return true; });
/** BecomePassiveIfMemoryPresent */
export const soothe = (b: Brain, key: Key, ticks: number) => once(b, ['!calm', key], (_t, m) => { m.setFor('calm', true, ticks); m.forget('target'); return true; });
/** EraseMemoryIf */
export const drop = (b: Brain, key: Key, when: () => boolean) => once(b, [key], (_t, m) => { if (!when()) return false; m.forget(key); return true; });
