// Поведения: смотреть, подойти поболтать, играть
import { share } from '../../npc/bag.ts';
import { tell } from '../../npc/gossip.ts';
import type { Ent } from '../../base.ts';
import { f32 } from '../../base.ts';
import type { Mob } from '../../mob.ts';
import { mcos, msin } from '../../../mth.ts';
import { wrap } from '../angles.ts';
import { dist2, type Brain } from '../brain.ts';
import { lasting, mindOf, now, onEnt, once, paceOf, type Act, type Pace } from '../mind.ts';

type Who = (o: Ent) => boolean;
export const kind = (type: string): Who => o => type === 'player' ? o.kind === 'player' : (o as Mob).type === type;
/** LookAtTargetSink: смотрит, куда записано */
export const lookOut = (b: Brain) => lasting(b, ['look'], { min: 45, max: 90, keep: () => !!mindOf(b).get('look')?.seen(), tick: () => { const [x, y, z] = mindOf(b).get('look')!.at(); b.lookAt(x, y, z); }, stop: () => mindOf(b).forget('look') });
/** SetEntityLookTarget */
export const lookAt = (b: Brain, who: Who, dist = 8) => once(b, ['!look', 'seen'], (_t, m) => { const o = m.get('seen')!.first(o => who(o) && b.far(now(b, o) ?? o) <= dist * dist); if (o) m.set('look', onEnt(b, o)); return !!o; });
/** SetLookAndInteract: игрок рядом */
export const greet = (b: Brain, who: Who, dist: number) => once(b, ['!mate', 'seen'], (_t, m) => { const o = m.get('seen')!.first(o => who(o) && b.far(now(b, o) ?? o) <= dist * dist); if (!o) return false; m.set('mate', o); m.set('look', onEnt(b, o)); return true; });
/** подойти к кому-то и смотреть на него */
function approach(b: Brain, o: Ent, speed: number, near: number, eyes = false) { const m = mindOf(b); m.set('look', onEnt(b, o)); m.set('walk', { to: onEnt(b, o, eyes), speed: f32(speed), near }); }
/** InteractWith: к ближайшему в 8 блоках; as — в какую память, me — годится ли сам */
export const visit = (b: Brain, who: Who, speed: number, near: number, as: 'mate' | 'breed' = 'mate', me = () => true) => once(b, ['!walk', 'seen'], (_t, m) => {
  const s = m.get('seen')!; if (!me() || !s.first(who)) return false; const o = s.first(o => who(o) && b.far(now(b, o) ?? o) <= 64); if (o) { m.set(as, o); approach(b, o, speed, near); } return true;
});
/** SetWalkTargetFromLookTarget: на что смотрел — туда и пошёл; may — можно ли туда */
export const follow = (b: Brain, speed: Pace, near: number, may: () => boolean = () => true) => once(b, ['!walk', 'look'], (_t, m) => { if (!may()) return false; m.set('walk', { to: m.get('look')!, speed: f32(paceOf(speed)), near }); return true; });
/** SocializeAtBell */
export const socialize = (b: Brain) => once(b, ['meeting', 'seen', '!mate'], (_t, m) => {
  const s = m.get('seen')!, v = kind('villager'), c = m.get('meeting')!; if (m.lvl.int(100) !== 0 || !(dist2(b.e, c[0] + .5, c[1] + .5, c[2] + .5) < 16) || !s.first(v)) return false;
  const o = s.first(o => v(o) && b.far(o) <= 32); if (o) { m.set('mate', o); approach(b, o, .3, 1); } return true;
});
/** BehaviorUtils.lockGazeAndWalkToEachOther */
export function together(b: Brain, o: Mob, speed = .5, near = 2) { const q = b.env.mind(o); approach(b, o, speed, near, true); if (mindOf(q)) approach(q, b.e, speed, near, true); }
/** RandomLookAround: изредка оглядывается — не дальше wide° вбок */
export const gaze = (b: Brain, every: readonly number[], wide: number) => lasting(b, ['!look', '!gazeCd'], { start: () => {
  const { e, rnd: r } = b, m = mindOf(b); r.float(); const a = f32(f32(-wrap(f32(f32(e.rot + f32(f32(2 * r.float()) * wide)) - wide)) * f32(Math.PI / 180)) - f32(Math.PI)), p = [e.x - msin(a), e.y + b.eye, e.z - mcos(a)];
  m.set('look', { at: () => p, cell: () => p.map(Math.floor), seen: () => true }); m.set('gazeCd', r.int(every[1] - every[0] + 1) + every[0]);
} });
/** TradeWithVillager: сходятся и смотрят друг на друга. Рядом — сплетничают. ponytail: еду не передают — вместе с инвентарём жителя */
export function chat(b: Brain): Act {
  let gives = false;
  const can = () => { const m = mindOf(b), o = m.get('mate') as Mob | undefined; return !!o && o.type === 'villager' && o.hp > 0 && !o.removed && m.get('seen')!.has(o); };
  return lasting(b, ['mate', 'seen'], { can, keep: () => { const m = mindOf(b); return m.has('mate') && m.has('seen') && can(); }, start: () => { const o = mindOf(b).get('mate') as Mob; together(b, o); gives = o.vil?.job === 'farmer' && b.e.vil?.job !== 'farmer'; }, tick: t => { const o = mindOf(b).get('mate') as Mob; if (b.far(o) <= 5) { together(b, o); tell(b, o, t); share(b, o, gives); } }, stop: () => mindOf(b).forget('mate') });
}
/** PlayTagWithOtherKids: догоняет того, за кем гонятся, или кого-нибудь; гонятся за ним — убегает */
export const tag = (b: Brain) => once(b, ['kids', '!walk'], (_t, m) => {
  if (m.lvl.int(10) !== 0) return false; const kids = m.get('kids')!, prey = (o: Mob) => mindOf(b.env.mind(o))?.get('mate');
  if (kids.some(k => prey(k)?.id === b.e.id)) { for (let i = 0; i < 10; i++) { const p = b.land(20, 8); if (p && b.env.places.village(p)) { m.set('walk', { to: { at: () => p, cell: () => p, seen: () => true }, speed: f32(.6), near: 0 }); break; } } return true; }
  const n = new Map<number, [Ent, number]>(); for (const k of kids) { const o = prey(k); if (o) n.set(o.id, [o, (n.get(o.id)?.[1] ?? 0) + 1]); }
  const o = [...n.values()].filter(q => q[1] <= 5).sort((p, q) => p[1] - q[1])[0]?.[0] ?? kids[0]; m.set('mate', o); approach(b, o, .6, 1); return true;
});
