// Таран (PrepareRamNearestTarget, RamTarget): отходит на 4–7 блоков по прямой, секунду целится, опустив голову, и бежит; врезалась в дерево или камень — может потерять рог
import { f32, nm, type Ent } from '../../base.ts';
import type { Brain } from '../brain.ts';
import { lasting, mindOf, now, onCell, onEnt, steps, type Act } from '../mind.ts';
import { malusOf, pathType } from '../path.ts';
import { between } from './animal.ts';

type Ram = { every: () => readonly number[], force: () => number, damage: () => number, low: (on: boolean) => void, /** голос: prepare_ram, ram_impact */ say: (what: string) => void, /** потерять рог */ snap: () => void };
/** направления — как Direction.Plane.HORIZONTAL */
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]], SNAPS = /^((acacia|birch|oak|jungle|spruce|dark_oak|pale_oak|mangrove|cherry|poplar)_log|stone|packed_ice|(iron|coal|copper|emerald)_ore)$/;
/** кого таранит: всех, кроме своих */
const prey = (b: Brain) => (o: Ent) => { const n = now(b, o); return !!n && (o.kind === 'player' ? !b.env.safe() : (o as { type?: string }).type !== b.e.type) && b.see(n); };
const cellOf = (b: Brain, o: Ent) => { const n = now(b, o) ?? o; return [Math.floor(n.x), Math.floor(n.y), Math.floor(n.z)]; };

export function prepare(b: Brain, o: Ram): Act {
  const { env } = b; let aim: { from: number[], to: number[], who: Ent } | null = null, since: number | null = null;
  const stands = (p: number[]) => b.solidUnder(p[0], p[1], p[2]) && malusOf(b.walker(), pathType(env.get, env.minY, p[0], p[1], p[2])) === 0;
  const choose = (who: Ent) => { // calculateRammingStartPosition
    since = null; aim = null; const to = cellOf(b, who), c = b.cell(), l: number[][] = []; if (!stands(to)) return;
    for (const [dx, dz] of SIDES) { let n = 0; while (n < 7 && stands([to[0] + dx * (n + 1), to[1], to[2] + dz * (n + 1)])) n++; if (n >= 4) l.push([to[0] + dx * n, to[1], to[2] + dz * n]); }
    const d = (p: number[]) => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2, from = l.sort((p, q) => d(p) - d(q)).find(p => b.create(p, 0)?.ok); if (from) aim = { from, to, who };
  };
  return lasting(b, ['!ramCd', 'seen', '!ram'], {
    min: 160, start: () => { const t = mindOf(b).get('seen')!.first(prey(b)); if (t) choose(t); }, keep: () => !!aim && !!now(b, aim.who),
    stop: () => { const m = mindOf(b); if (!m.has('ram')) { o.low(false); m.set('ramCd', o.every()[0]); } },
    tick: t => {
      const m = mindOf(b), { from, to, who } = aim!; m.set('walk', { to: onCell(from), speed: 1.25, near: 0 }); m.set('look', onEnt(b, who));
      if (steps(cellOf(b, who), to)) { o.low(false); b.path = null; choose(who); return; } if (steps(b.cell(), from)) return;
      o.low(true); since ??= t; if (t - since < 20) return; m.set('ram', [to[0] + .5 + .5 * Math.sign(to[0] - from[0]), to[1], to[2] + .5 + .5 * Math.sign(to[2] - from[2])]); o.say('prepare_ram'); aim = null;
    },
  });
}
export function ram(b: Brain, o: Ram): Act {
  const { e, env } = b; let dir = [0, 0];
  const end = () => { o.low(false); const m = mindOf(b); m.set('ramCd', between(b, o.every())); m.forget('ram'); };
  return lasting(b, ['!ramCd', 'ram'], {
    min: 200, keep: () => mindOf(b).has('ram'),
    start: () => { const m = mindOf(b), p = m.get('ram')!, c = b.cell(), x = c[0] - p[0], z = c[2] - p[2], l = Math.sqrt(x * x + z * z); dir = l < f32(1e-5) ? [0, 0] : [x / l, z / l]; m.set('walk', { to: onCell(p.map(Math.floor)), speed: 3, near: 0 }); },
    tick: () => {
      const t = env.living(e, 0).find(prey(b)); if (t) { env.ram(e, t, o.damage(), f32(Math.max(f32(.2), Math.min(3, f32(b.speed * f32(1.65))))) * o.force(), dir); end(); o.say('ram_impact'); return; }
      const l = Math.sqrt(e.vx * e.vx + e.vz * e.vz), k = l < f32(1e-5) ? 0 : 1 / l, x = Math.floor(e.x + (k && e.vx / l)), y = Math.floor(e.y), z = Math.floor(e.z + (k && e.vz / l));
      if (SNAPS.test(nm(env.get(x, y, z))) || SNAPS.test(nm(env.get(x, y + 1, z)))) { o.say('ram_impact'); o.snap(); end(); } else if (!mindOf(b).has('walk')) end();
    },
  });
}
