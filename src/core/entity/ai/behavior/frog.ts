// Поведения лягушки: квакать, выйти на берег, найти берег у воды, отложить икру, поймать языком
import { boxesNear, f32, type Ent } from '../../base.ts';
import { FLAG, info } from '../../../world/game.ts';
import { fluidOf } from '../../../world/fluid.ts';
import type { Mob } from '../../mob.ts';
import { POSE, eats } from '../../animal/frog.ts';
import { around } from '../around.ts';
import { foot, type Brain } from '../brain.ts';
import { lasting, mindOf, now, onCell, onEnt, once, type Act } from '../mind.ts';

/** Direction.Plane.HORIZONTAL */
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const water = (b: Brain, x: number, y: number, z: number) => fluidOf(b.env.get(x, y, z) ?? undefined)?.t === 'water';
/** в клетке ничто не мешает (getCollisionShape пустая) */
const open = (b: Brain, x: number, y: number, z: number) => y >= b.env.minY && !boxesNear(b.env.get, b.env.minY, [x, y, z, x + 1, y + 1, z + 1], [0, 0, 0]).some(o => o[6] === x && o[7] === y && o[8] === z);
const sturdy = (b: Brain, x: number, y: number, z: number) => { if (y < b.env.minY) return true; const s = b.env.get(x, y, z); return !!s && !!info(s)?.collision.some(q => q[0] <= -.5 && q[2] <= -.5 && q[3] >= .5 && q[5] >= .5 && q[4] >= .5); };

/** Croak: 3 секунды надувается; в воде — молча ждёт */
export function croak(b: Brain): Act {
  let n = 0; return lasting(b, ['!walk'], { min: 100, can: () => POSE(b).is === 'stand', keep: () => n < 60, start: () => { if (!(b.e.water > 0) && !(b.e.lava > 0)) { POSE(b).is = 'croak'; n = 0; } }, tick: () => { n++; }, stop: () => { POSE(b).is = 'stand'; } });
}
/** раз в wait тиков, пока делать нечего, ищет вокруг клетку и идёт к ней */
function search(b: Brain, r: number, wait: number, speed: number, near: number, wet: boolean, fits: (p: number[]) => boolean): Act {
  let next = 0;
  return once(b, ['!target', '!walk'], (t, m) => {
    const c = b.cell(); if (water(b, c[0], c[1], c[2]) !== wet) return false; if (t < next) { next = t + wait; return true; }
    for (const p of around(c, r)) if ((p[0] !== c[0] || p[2] !== c[2]) && fits(p)) { m.set('look', onCell(p)); m.set('walk', { to: onCell(p), speed: f32(speed), near }); break; } next = t + wait; return true;
  });
}
/** TryFindLand: из воды — на берег */
export const ashore = (b: Brain, r: number, speed: number) => search(b, r, 60, speed, 1, true, ([x, y, z]) => !fluidOf(b.env.get(x, y, z) ?? undefined) && open(b, x, y, z) && sturdy(b, x, y - 1, z));
/** TryFindLandNearLiquid: место на берегу у самой воды */
export const sip = (b: Brain, r: number, speed: number) => search(b, r, 40, speed, 0, false, ([x, y, z]) => open(b, x, y, z) && !open(b, x, y - 1, z) && SIDES.some(([i, j]) => !b.env.get(x + i, y, z + j) && water(b, x + i, y - 1, z + j)));
/** TryLaySpawnOnFluidNearLand: рядом вода — икра на неё */
export const lay = (b: Brain) => once(b, ['!target', 'walk', 'pregnant'], (_t, m) => {
  const { e, env } = b, [x, y, z] = b.cell(); if (e.water > 0 || !e.onGround) return false;
  for (const [i, j] of SIDES) if (!sturdy(b, x + i, y - 1, z + j) && water(b, x + i, y - 1, z + j) && !env.get(x + i, y, z + j)) { env.set(x + i, y, z + j, 'minecraft:frogspawn'); env.sound(e, 'entity.frog.lay_spawn', 1, 1); m.forget('pregnant'); break; } return true;
});
/** ShootTongue: подбежать, выстрелить языком — добыча летит к ней — и съесть */
export function tongue(b: Brain): Act {
  const { e, env } = b; let step: 'go' | 'catch' | 'eat' | 'done' = 'done', n = 0, wait = 0; const at = (o: Ent) => foot(now(b, o) ?? o), run = (o: Ent) => { mindOf(b).set('walk', { to: onCell(at(o)), speed: 2, near: 0 }); wait = 10; };
  return lasting(b, ['!walk', 'target', '!panic'], {
    min: 100,
    can: () => {
      const m = mindOf(b), o = m.get('target')!, c = at(o), p = b.create(c, 0), l = p?.nodes[p.nodes.length - 1], ok = !!l && Math.abs(l.x - c[0]) + Math.abs(l.y - c[1]) + Math.abs(l.z - c[2]) < 1.75;
      if (!ok) { const d = [...m.get('dodged') ?? []]; if (!d.includes(o.id)) { if (d.length === 5) d.shift(); d.push(o.id); } m.forget('target'); m.setFor('dodged', d, 100); } return ok && POSE(b).is !== 'croak' && eats(o as Mob);
    },
    start: () => { const m = mindOf(b), o = m.get('target')!; m.set('look', onEnt(b, o)); m.set('bite', o); run(o); step = 'go'; },
    keep: () => { const m = mindOf(b); return m.has('target') && step !== 'done' && !m.has('panic'); }, stop: () => { mindOf(b).forget('target', 'bite'); POSE(b).is = 'stand'; },
    tick: () => {
      const m = mindOf(b), o = m.get('target') as Mob; m.set('bite', o);
      if (step === 'go') {
        if (f32(Math.sqrt(f32(b.far(o)))) < 1.75) {
          env.sound(e, 'entity.frog.tongue', 2, 1); POSE(b).is = 'tongue'; const d = [e.x - o.x, e.y - o.y, e.z - o.z], l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), k = l < f32(1e-5) ? 0 : 1; [o.vx, o.vy, o.vz] = d.map(v => k && v / l * .75); n = 0; step = 'catch';
        } else if (wait <= 0) run(o); else wait--;
      } else if (step === 'catch') { if (n++ >= 6) { step = 'eat'; env.sound(e, 'entity.frog.eat', 2, 1); if (o.hp > 0 && !o.removed) { env.strike(e, o); if (o.hp <= 0) env.remove(o); } } } else if (n >= 10) step = 'done'; else n++;
    },
  });
}
