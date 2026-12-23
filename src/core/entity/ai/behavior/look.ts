// Поведения: смотреть, подойти поболтать, играть
import type { Ent } from '../../base.ts';
import { f32 } from '../../base.ts';
import type { Mob } from '../../mob.ts';
import { dist2, type Brain } from '../brain.ts';
import { lasting, mindOf, now, onEnt, once, type Act } from '../mind.ts';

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
/** InteractWith: к ближайшему в 8 блоках */
export const visit = (b: Brain, who: Who, speed: number, near: number) => once(b, ['!walk', 'seen'], (_t, m) => {
  const s = m.get('seen')!; if (!s.first(who)) return false; const o = s.first(o => who(o) && b.far(now(b, o) ?? o) <= 64); if (o) { m.set('mate', o); approach(b, o, speed, near); } return true;
});
/** SetWalkTargetFromLookTarget: на что смотрел — туда и пошёл */
export const follow = (b: Brain, speed: number, near: number) => once(b, ['!walk', 'look'], (_t, m) => { m.set('walk', { to: m.get('look')!, speed: f32(speed), near }); return true; });
/** SocializeAtBell */
export const socialize = (b: Brain) => once(b, ['meeting', 'seen', '!mate'], (_t, m) => {
  const s = m.get('seen')!, v = kind('villager'), c = m.get('meeting')!; if (m.lvl.int(100) !== 0 || !(dist2(b.e, c[0] + .5, c[1] + .5, c[2] + .5) < 16) || !s.first(v)) return false;
  const o = s.first(o => v(o) && b.far(o) <= 32); if (o) { m.set('mate', o); approach(b, o, .3, 1); } return true;
});
/** BehaviorUtils.lockGazeAndWalkToEachOther */
function together(b: Brain, o: Mob) { const q = b.env.mind(o); approach(b, o, .5, 2, true); if (mindOf(q)) approach(q, b.e, .5, 2, true); }
/** TradeWithVillager: сходятся и смотрят друг на друга. ponytail: еду не передают и не сплетничают — вместе с инвентарём жителя */
export function chat(b: Brain): Act {
  const can = () => { const m = mindOf(b), o = m.get('mate') as Mob | undefined; return !!o && o.type === 'villager' && o.hp > 0 && !o.removed && m.get('seen')!.has(o); };
  return lasting(b, ['mate', 'seen'], { can, keep: () => { const m = mindOf(b); return m.has('mate') && m.has('seen') && can(); }, start: () => together(b, mindOf(b).get('mate') as Mob), tick: () => { const o = mindOf(b).get('mate') as Mob; if (b.far(o) <= 5) together(b, o); }, stop: () => mindOf(b).forget('mate') });
}
/** ShowTradesToPlayer: смотрит на игрока 2 секунды. ponytail: товар в руках не показывает — вместе с торговлей */
export function show(b: Brain): Act {
  let left = 0; const can = () => { const o = mindOf(b).get('mate'), p = o && now(b, o); return !!p && p.kind === 'player' && b.e.hp > 0 && b.e.age >= 0 && b.far(p) <= 17; }, look = () => { const o = mindOf(b).get('mate')!; mindOf(b).set('look', onEnt(b, o)); };
  return lasting(b, ['mate'], { min: 400, max: 1600, can, start: () => { look(); left = 40; }, keep: () => can() && left > 0, tick: () => { look(); left--; }, stop: () => mindOf(b).forget('mate') });
}
/** PlayTagWithOtherKids: догоняет того, за кем гонятся, или кого-нибудь; гонятся за ним — убегает */
export const tag = (b: Brain) => once(b, ['kids', '!walk'], (_t, m) => {
  if (m.lvl.int(10) !== 0) return false; const kids = m.get('kids')!, prey = (o: Mob) => mindOf(b.env.mind(o))?.get('mate');
  if (kids.some(k => prey(k)?.id === b.e.id)) { for (let i = 0; i < 10; i++) { const p = b.land(20, 8); if (p && b.env.places.village(p)) { m.set('walk', { to: { at: () => p, cell: () => p, seen: () => true }, speed: f32(.6), near: 0 }); break; } } return true; }
  const n = new Map<number, [Ent, number]>(); for (const k of kids) { const o = prey(k); if (o) n.set(o.id, [o, (n.get(o.id)?.[1] ?? 0) + 1]); }
  const o = [...n.values()].filter(q => q[1] <= 5).sort((p, q) => p[1] - q[1])[0]?.[0] ?? kids[0]; m.set('mate', o); approach(b, o, .6, 1); return true;
});
