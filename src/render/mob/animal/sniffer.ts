// Нюхач (SnifferModel): ходит, водит носом по земле, принюхивается, копает, встаёт, радуется – по кадрам из игры
import { state, type MobLook } from '../view.ts';
import { play } from '../anim.ts';

const S = state(() => ({ /** чем занят (Sniffer.State) и с какого возраста */ does: 0, since: 0 })), HOW = ['', 'happy', 'sniffsniff', 'longsniff', '', 'dig', 'stand_up'], SEARCH = 4;
export const sniffer: MobLook = {
  layers: v => v.baby ? [{ m: 'sniffer_baby', t: 'sniffer/snifflet' }] : [{ m: 'sniffer', t: 'sniffer/sniffer' }], moves: v => !!HOW[v.act >> 6 & 7],
  tick: v => { const s = S(v), does = v.act >> 6 & 7; if (does !== s.does) { s.does = does; s.since = v.age; } },
  pose: (v, p) => { const s = S(v); play(p, s.does === SEARCH ? 'sniffer_search' : 'sniffer_walk', p.pos * .45, Math.min(1, p.spd * 100)); if (HOW[s.does]) play(p, 'sniffer_' + HOW[s.does], Math.max(0, p.age - s.since) / 20); },
};
