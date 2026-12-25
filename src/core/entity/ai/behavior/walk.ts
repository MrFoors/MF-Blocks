// Поведения: идти, гулять, убегать, плавать
import { fluidOf } from '../../../world/fluid.ts';
import { f32, nm, type Ent } from '../../base.ts';
import { mcos, msin } from '../../../mth.ts';
import { around } from '../around.ts';
import { air } from '../goal/fly.ts';
import { dist2, type Brain } from '../brain.ts';
import { lasting, mindOf, now, onCell, once, steps, type Act, type Key, type Walk } from '../mind.ts';
import type { Path } from '../path.ts';

/** дошёл ли (reachedTarget) */
const there = (b: Brain, w: Walk) => steps(w.to.cell(), b.cell()) <= w.near;

/** MoveToTargetSink: идёт туда, что записано в память; не вышло — забывает */
export function walkOut(b: Brain, min = 150, max = 250, on?: { start: () => void, stop: () => void }): Act {
  let path: Path | null = null, last: number[] | null = null, speed = 1, rest = 0;
  const plan = (w: Walk, t: number) => {
    const m = mindOf(b), c = w.to.cell(); path = b.create(c, 0); speed = w.speed;
    if (there(b, w)) { m.forget('lost'); return false; }
    if (path?.ok) m.forget('lost'); else if (!m.has('lost')) m.set('lost', t);
    if (path) return true; const p = b.toward(c[0] + .5 - b.e.x, c[2] + .5 - b.e.z, 10, 7); path = p && b.create(p, 0); return !!path;
  };
  const start = () => { mindOf(b).set('path', path); b.walkOn(path, speed); on?.start(); };
  return lasting(b, ['!path', 'walk'], {
    min, max, start,
    can: t => {
      if (rest > 0) { rest--; return false; } const m = mindOf(b), w = m.get('walk')!, done = there(b, w);
      if (!done && plan(w, t)) { last = w.to.cell(); return true; } m.forget('walk'); if (done) m.forget('lost'); return false;
    },
    keep: () => { const w = mindOf(b).get('walk'); return !!path && !!last && !b.done() && !!w && !there(b, w); },
    tick: t => {
      if (path !== b.path) { path = b.path; mindOf(b).set('path', path); } const w = mindOf(b).get('walk')!; if (!path) return;
      const c = w.to.cell(); if ((c[0] - last![0]) ** 2 + (c[1] - last![1]) ** 2 + (c[2] - last![2]) ** 2 > 4 && plan(w, t)) { last = w.to.cell(); start(); }
    },
    stop: () => { const m = mindOf(b), w = m.get('walk'); if (w && !there(b, w) && b.stuck) rest = m.lvl.int(40); b.path = null; m.forget('walk', 'path'); path = null; on?.stop(); },
  });
}
/** Swim: всплывает */
export function swim(b: Brain, deep = () => b.e.water > .4 || b.e.lava > 0): Act {
  return lasting(b, [], { can: deep, keep: deep, tick: () => { if (b.rnd.float() < f32(.8)) b.jump = true; } });
}
const go = (b: Brain, p: number[] | null, speed: number, near: number) => mindOf(b).set('walk', p && { to: onCell(p), speed: f32(speed), near });

/** RandomStroll: куда глаза глядят */
export const stroll = (b: Brain, speed: number, h = 10, v = 7, may: () => boolean = () => true) => once(b, ['!walk'], () => { if (!may()) return false; go(b, b.land(h, v), speed, 0); return true; });
const TIERS = [[1, 1], [3, 3], [5, 5], [6, 5], [7, 7], [10, 7]];
/** RandomStroll.swim: наугад в воде, и дальше в ту же сторону, пока там вода */
export const paddle = (b: Brain, speed: number) => once(b, ['!walk'], () => {
  const { e, env } = b; if (!(e.water > 0)) return false; let to: number[] | null = null;
  for (const [h, v] of TIERS) {
    let p: number[] | null = null;
    if (!to) { let c = b.anywhere(h, v), n = 0; while (c && fluidOf(env.get(c[0], c[1], c[2]) ?? undefined)?.t !== 'water' && n++ < 10) c = b.anywhere(h, v); p = c && [c[0] + .5, c[1], c[2] + .5]; }
    else { const x = to[0] - e.x, y = to[1] - e.y, z = to[2] - e.z, l = Math.sqrt(x * x + y * y + z * z), k = l < f32(1e-5) ? 0 : 1; p = [e.x + (k && x / l) * h, e.y + (k && y / l) * v, e.z + (k && z / l) * h]; }
    if (!p || !fluidOf(env.get(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])) ?? undefined) || !b.strays(h) && !b.inYard(p)) break; to = p; // за край дома (homeRadius) не плывёт
  }
  go(b, to && to.map(Math.floor), speed, 0); return true;
});
/** TryFindLiquid: на суше — к воде рядом, лучше открытой сверху */
export function seek(b: Brain, r: number, speed: number): Act {
  let next = 0;
  return once(b, ['!target', '!walk'], (t, m) => {
    const c = b.cell(), wet = (p: number[]) => fluidOf(b.env.get(p[0], p[1], p[2]) ?? undefined)?.t === 'water'; if (wet(c)) return false; if (t < next) { next = t + 22; return true; } let to: number[] | null = null;
    for (const p of around(c, r)) { if (p[0] === c[0] && p[2] === c[2] || nm(b.env.get(p[0], p[1], p[2])) !== 'water') continue; if (!b.env.get(p[0], p[1] + 1, p[2])) { to = p; break; } if (!to && !near(b, p, 1.5)) to = p; }
    if (to) { m.set('look', onCell(to)); m.set('walk', { to: onCell(to), speed: f32(speed), near: 0 }); } next = t + 40; return true;
  });
}
/** RandomStroll.fly: по воздуху, куда смотрит */
export const flutter = (b: Brain, speed: number) => once(b, ['!walk'], () => { const a = f32(-b.e.head * f32(Math.PI / 180)), c = f32(b.e.pitch * f32(Math.PI / 180)), k = mcos(c); go(b, air(b, { x: f32(msin(a) * k), z: f32(mcos(a) * k), h: 10, v: 7, up: -2 }), speed, 0); return true; });
/** VillageBoundRandomStroll: гуляет; вне деревни — в сторону ближайшей */
export const wander = (b: Brain, speed: number, h = 10, v = 7) => once(b, ['!walk'], () => {
  const pl = b.env.places, c = b.cell(); let p: number[] | null = null;
  if (!pl.village(c)) { // findSectionClosestToVillage: лучший из участков вокруг
    const s = c.map(q => (q >> 4) * 16 + 8); let d = pl.far(c), best: number[] | null = null;
    for (let z = -2; z <= 2; z++) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const q = [s[0] + x * 16, s[1] + y * 16, s[2] + z * 16], n = pl.far(q); if (n < d) { d = n; best = q; } }
    if (best) { go(b, b.toward(best[0] + .5 - b.e.x, best[2] + .5 - b.e.z, h, v), speed, 0); return true; }
  }
  p = b.land(h, v); go(b, p, speed, 0); return true;
});
/** StrollAroundPoi: недалеко от места — раз в 9 секунд */
export function strollAround(b: Brain, key: 'job' | 'meeting' | 'home', speed: number, max: number): Act {
  let next = -1; return once(b, [key], (t, m) => { if (!near(b, m.get(key)!, max)) return false; if (t > next) { go(b, b.land(8, 6), speed, 1); next = t + 180; } return true; });
}
/** StrollToPoi: подойти к месту — раз в 4 секунды */
export function strollTo(b: Brain, key: 'job' | 'home', speed: number, close: number, max: number): Act {
  let next = -1; return once(b, [key], (t, m) => { if (!near(b, m.get(key)!, max)) return false; if (t > next) { go(b, m.get(key)!, speed, close); next = t + 80; } return true; });
}
/** StrollToPoiList: к одной из грядок — раз в 5 секунд */
export function strollFields(b: Brain, speed: number, close: number, max: number): Act {
  let next = -1; return once(b, ['fields', 'job'], (t, m) => { const l = m.get('fields')!, p = l[m.lvl.int(l.length)]; if (!near(b, m.get('job')!, max)) return false; if (t > next) { go(b, p, speed, close); next = t + 100; } return true; });
}
const near = (b: Brain, c: number[], d: number) => (c[0] + .5 - b.e.x) ** 2 + (c[1] + .5 - b.e.y) ** 2 + (c[2] + .5 - b.e.z) ** 2 < d * d;

/** SetWalkTargetFromBlockMemory: домой, на работу, к колоколу. Далеко — по частям; не дойти слишком долго — место отдаёт */
export const walkTo = (b: Brain, key: 'home' | 'job' | 'meeting', speed: number, close: number, far: number, patience: number) => once(b, ['!walk', key], (t, m) => {
  const c = m.get(key)!, lost = m.get('lost'), quit = () => { release(b, key); m.forget(key); m.set('lost', t); return true; };
  if (lost !== undefined && t - lost > patience) return quit(); const d = steps(c, b.cell());
  if (d > far) { let p: number[] | null = null; for (let i = 1; !p || steps(p, b.cell()) > far; i++) { p = b.toward(c[0] + .5 - b.e.x, c[2] + .5 - b.e.z, 15, 7); if (i === 1000) return quit(); } go(b, p, speed, close); }
  else if (d > close) go(b, c, speed, close);
  return true;
});
/** Villager.releasePoi */
export function release(b: Brain, key: Key & ('home' | 'job' | 'maybe' | 'meeting')) { const c = mindOf(b)?.get(key) ?? b.e.mem?.[key]; if (c && b.env.places.type(c)) b.env.places.release(c); }

/** SetWalkTargetAwayFrom с перебиванием: от блока или моба прочь, даже если уже куда-то шёл (cut) */
export const shun = (b: Brain, key: 'repel' | 'avoid' | 'piglins', speed: number, dist: number, cut = false) => once(b, [key], (_t, m) => {
  const w = m.get('walk'); if (w && !cut) return false; const v = m.get(key)!, o = Array.isArray(v) && typeof v[0] === 'number' ? { x: v[0] + .5, y: v[1] as number, z: (v[2] as number) + .5 } : (Array.isArray(v) ? v[0] : v) as Ent, { e } = b;
  if (!(dist2(o, e.x, e.y, e.z) < dist * dist)) return false;
  if (w && w.speed === f32(speed)) { const c = w.to.at(); if ((c[0] - e.x) * (o.x - e.x) + (c[1] - e.y) * (o.y - e.y) + (c[2] - e.z) * (o.z - e.z) < 0) return false; }
  for (let i = 0; i < 10; i++) { const X = e.x - o.x, Y = e.y - o.y, Z = e.z - o.z, still = !X && !Y && !Z, p = b.toward(still ? b.rnd.double() - .5 : X, still ? b.rnd.double() - .5 : Z, 16, 7, true); if (p) { go(b, p, speed, 0); break; } }
  return true;
});
/** SetWalkTargetAwayFrom: ближе dist — прочь; уже бежит в верную сторону — пусть бежит */
export const flee = (b: Brain, key: 'hostile' | 'hurtBy', speed: number, dist: number) => once(b, ['!walk', key], (_t, m) => {
  const o = now(b, m.get(key) as Ent) ?? m.get(key) as Ent; if (!(dist2(o, b.e.x, b.e.y, b.e.z) < dist * dist)) return false;
  for (let i = 0; i < 10; i++) { const X = b.e.x - o.x, Y = b.e.y - o.y, Z = b.e.z - o.z, still = !X && !Y && !Z, p = b.toward(still ? b.rnd.double() - .5 : X, still ? b.rnd.double() - .5 : Z, 16, 7, true); if (p) { go(b, p, speed, 0); break; } }
  return true;
});
