// Поведение «носить вещи из сундука в сундук» (TransportItemsBetweenContainers): находит ближайший нужный сундук, где ещё не был, идёт, секунды три роется в нём и берёт или кладёт стопку до 16 штук
import { info } from '../../../world/game.ts';
import { box, nm } from '../../base.ts';
import type { Brain } from '../brain.ts';
import { lasting, mindOf, onCell, type Act } from '../mind.ts';

/** что делает у сундука: берёт, нечего взять, кладёт, некуда положить */
export type Haul = 'get' | 'noget' | 'drop' | 'nodrop';
type To = { at: number[], state: string };
const CARRY = 16, LONG = 60;

/** from — откуда брать, to — куда класть; act — чем занят (t — сколько тиков; null — пошёл дальше); taken — в сундуке роется другой */
export function haul(b: Brain, speed: number, from: RegExp, to: RegExp, far: number, high: number, act: (what: Haul | null, at: number[], t: number) => void, taken: (cells: number[][]) => boolean): Act {
  const { e, env } = b; let goal: To | null = null, st: 'go' | 'queue' | 'work' = 'go', how: Haul | null = null, t = 0;
  const wanted = (s: string) => (e.grip ? to : from).test(nm(s)), same = (a: number[], c: number[]) => a[0] === c[0] && a[1] === c[1] && a[2] === c[2], busy = (g: To) => taken(env.chest(g.at)?.cells ?? [g.at]);
  const middle = (p: number[]) => { const a = box(e); return [p[0], p[1] + (a[4] - a[1]) / 2, p[2]]; };
  /** isWithinTargetDistance: коробка моба с серединой в p задевает сундук, раздутый на d вбок и на полблока вверх и вниз */
  const near = (d: number, g: To, p = middle([e.x, e.y, e.z])) => {
    const l = info(g.state)?.collision; if (!l?.length) return false; const a = box(e), h = [0, 1, 2].map(i => (a[i + 3] - a[i]) / 2), r = [d, .5, d];
    return [0, 1, 2].every(i => { const c = g.at[i] + .5, lo = Math.min(...l.map(q => q[i])) + c - r[i], hi = Math.max(...l.map(q => q[i + 3])) + c + r[i]; return lo < p[i] + h[i] && hi > p[i] - h[i]; });
  };
  const reach = () => b.path && b.done() ? 1 : .5;
  /** canSeeAnyTargetSide: видна ли хоть одна грань */
  const sees = (g: To, p: number[]) => { const c = g.at.map(v => v + .5); return [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]].some(d => { const q = env.clip(p, c.map((v, i) => v + d[i] * .5)); return !!q && same(q.slice(4), g.at); }); };
  /** hasValidTravellingPath */
  const way = (g: To) => { const p = b.path ?? b.create(g.at, 0), n = p?.nodes[p.nodes.length - 1], q = middle(n ? [n.x + .5, n.y, n.z + .5] : [e.x, e.y, e.z]), ok = near(reach(), g, q); return !p && !ok || ok && sees(g, q); };
  const quit = () => { t = 0; goal = null; b.path = null; mindOf(b).forget('walk'); }, clear = () => { quit(); mindOf(b).forget('visited', 'cutOff'); };
  /** идти некуда — отдых 7 секунд */
  const rest = () => { clear(); mindOf(b).set('haulCd', 140); };
  const move = () => { act(null, goal?.at ?? [], 0); st = 'go'; how = null; t = 0; };
  const halt = () => { b.path = null; b.xxa = b.yya = 0; b.setSpeed(0); e.vx = e.vz = 0; };
  const walk = () => { const m = mindOf(b); if (goal) { m.set('look', onCell(goal.at)); m.set('walk', { to: onCell(goal.at), speed, near: 0 }); } };
  const add = (key: 'visited' | 'cutOff', max: number, at: number[]) => { const m = mindOf(b), l = (m.get(key) ?? []).filter(c => !same(c, at)); l.push(at); if (l.length > max) rest(); else m.setFor(key, l, 6000); };
  function valid() {
    const g = goal; if (!g || !wanted(g.state) || nm(env.get(g.at[0], g.at[1], g.at[2]) ?? undefined) !== nm(g.state) || env.lidStuck(g.at)) return false; if (st !== 'go' || way(g)) return true;
    const m = mindOf(b); m.setFor('visited', (m.get('visited') ?? []).filter(c => !same(c, g.at)), 6000); add('cutOff', 50, g.at); return false;
  }
  function find() {
    const c = b.cell(), m = mindOf(b), been = [...m.get('visited') ?? [], ...m.get('cutOff') ?? []]; let best: To | null = null, d = Infinity;
    for (const at of env.chests([c[0] - far, c[1] - high, c[2] - far], [c[0] + far, c[1] + high, c[2] + far])) {
      const q = (at[0] + .5 - e.x) ** 2 + (at[1] + .5 - e.y) ** 2 + (at[2] + .5 - e.z) ** 2; if (q >= d) continue; const state = env.get(at[0], at[1], at[2])!; if (!wanted(state)) continue;
      const box = env.chest(at); if (!box || box.cells.some(k => been.some(v => same(v, k)))) continue; best = { at, state }; d = q;
    }
    return best;
  }
  function done(g: To) { // doReachedTargetInteraction: взял или положил
    const c = env.chest(g.at); if (!c) { quit(); return; } if (!e.grip) { const it = c.take(CARRY); if (it) { e.grip = it; clear(); } else quit(); return; }
    if (!c.empty() && !c.has(e.grip.id)) { quit(); return; } e.grip = c.put(e.grip) ?? undefined; if (e.grip) quit(); else clear();
  }
  return lasting(b, ['!haulCd', '!panic'], {
    endless: true, start: () => { b.deep = true; }, keep: () => !mindOf(b).has('haulCd') && !mindOf(b).has('panic'), stop: () => { move(); b.deep = false; },
    tick: () => {
      if (!valid()) { quit(); goal = find(); if (goal) { const at = goal.at; move(); add('visited', 10, at); } else rest(); if (!goal) { move(); b.deep = false; } return; }
      if (st === 'queue' && !busy(goal!)) { st = 'go'; walk(); }
      if (st === 'go') {
        const g = goal!; if (near(3, g) && busy(g)) { halt(); st = 'queue'; } else if (near(reach(), g)) { const c = env.chest(g.at); how = !e.grip ? !c || c.empty() ? 'noget' : 'get' : !c || c.empty() || c.has(e.grip.id) ? 'drop' : 'nodrop'; st = 'work'; } else walk();
      }
      if (st === 'work') { const g = goal!; if (!near(2, g)) move(); else { t++; mindOf(b).set('look', onCell(g.at)); halt(); if (how) act(how, g.at, t); if (t >= LONG) { done(g); move(); } } }
    },
  });
}
