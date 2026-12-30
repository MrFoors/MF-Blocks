// Дальний прыжок (LongJumpToRandomPos, LongJumpMidJump, LongJumpUtil): выбирает место до 5 блоков вокруг, куда пешком не дойти, примеряется 2 секунды и летит по дуге
import { f32, nm } from '../../base.ts';
import { bumps } from '../bump.ts';
import type { Brain } from '../brain.ts';
import { lasting, mindOf, onCell, type Act } from '../mind.ts';
import { malusOf, memo, pathType } from '../path.ts';
import { between } from './animal.ts';

type Jump = { every: readonly number[], wide: number, high: number, /** наибольшая скорость */ power: number, /** размер в полёте: ширина и высота */ size: () => number[], say: () => void, /** годится ли место (обычно — целый блок под ним и не опасно) */ lands?: (p: number[]) => boolean, /** какие места любит: через раз пробует сначала их (LongJumpToPreferredBlock) */ likes?: (p: number[]) => boolean };
const G = .08, ANGLES = [65, 70, 75, 80];

/** полёт (LongJumpMidJump): ничто не тормозит, тело сжато; pose — сжаться и встать обратно */
export function fly(b: Brain, every: readonly number[], pose: (on: boolean) => void): Act {
  const { e } = b;
  return lasting(b, ['air'], {
    min: 100, keep: () => !e.onGround, start: () => { b.slick = true; pose(true); },
    stop: () => { if (e.onGround) { e.vx *= f32(.1); e.vz *= f32(.1); b.env.sound(e, `entity.${e.type}.step`, 2, 1); } b.slick = false; pose(false); const m = mindOf(b); m.forget('air'); m.set('jumpCd', between(b, every)); },
  });
}
export function leap(b: Brain, o: Jump): Act {
  const { e, env } = b; let spots: [number[], number][] = [], sum = 0, tries = 0, at = [0, 0, 0], v: number[] | null = null, since = 0, wants = false, rest: number[][] = []; const later = () => mindOf(b).set('jumpCd', Math.trunc(between(b, o.every) / 2));
  /** по весу: чем дальше, тем чаще */
  const draw = () => { let n = mindOf(b).lvl.int(sum), i = 0; while ((n -= spots[i][1]) >= 0) i++; const p = spots[i]; spots.splice(i, 1); sum -= p[1]; return p[0]; };
  const next = () => { if (!wants) return draw(); while (spots.length) { const p = draw(); if (o.likes!(p)) return p; rest.push(p); } return rest.shift(); };
  const pick = (t: number) => { b.memo = memo(env.get, env.minY, b.cell()); try { choose(t); } finally { b.memo = undefined; } }; // мир и моб стоят, пока он выбирает
  const choose = (t: number) => {
    const c = b.cell();
    while (spots.length) {
      const p = next(); if (!p || p[0] === c[0] && p[2] === c[2] || !(o.lands ? o.lands(p) : b.solidUnder(p[0], p[1], p[2]) && malusOf(b.walker(), pathType(env.get, env.minY, p[0], p[1], p[2])) === 0)) continue;
      const to = aim(b, [p[0] + .5, p[1] + .5, p[2] + .5], o.power, o.size()); if (!to) continue;
      mindOf(b).set('look', onCell(p)); if (!b.createTo([p], 0, 8)?.ok) { v = to; since = t; return; }
    }
  };
  return lasting(b, ['!jumpCd', '!air'], {
    min: 200, can: () => { const ok = e.onGround && !(e.water > 0) && !(e.lava > 0) && nm(b.block(0)) !== 'honey_block'; if (!ok) later(); return ok; },
    keep: () => {
      const ok = at[0] === e.x && at[1] === e.y && at[2] === e.z && tries > 0 && !(e.water > 0) && (!!v || spots.length > 0), m = mindOf(b);
      if (!ok && !m.has('air')) { later(); m.forget('look'); } return ok;
    },
    start: () => {
      v = null; tries = 20; at = [e.x, e.y, e.z]; spots = []; sum = 0; const [X, Y, Z] = b.cell(), { wide: w, high: h } = o;
      for (let z = -w; z <= w; z++) for (let y = -h; y <= h; y++) for (let x = -w; x <= w; x++) if (x || y || z) { const d = x * x + y * y + z * z; spots.push([[X + x, Y + y, Z + z], d]); sum += d; }
      rest = []; wants = !!o.likes && b.rnd.float() < .5;
    },
    tick: t => { if (!v) { tries--; pick(t); } else if (t - since >= 40) { e.rot = e.yaw; b.slick = true; [e.vx, e.vy, e.vz] = v; mindOf(b).set('air', true); o.say(); } },
  });
}
/** calculateOptimalJumpVector: углы — вразнобой, первый, по которому долетит, ничего не задев */
function aim(b: Brain, to: number[], power: number, size: number[]) {
  const l = [...ANGLES]; if (!b.env.taped()) for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(b.env.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  for (const a of l) { const v = arc(b, to, power, a, size); if (v) return v; } return null;
}
/** calculateJumpVectorForAngle; size — примерить, не заденет ли по дороге */
export function arc(b: Brain, to: number[], power: number, angle: number, size?: number[]): number[] | null {
  const { e, env } = b; let X = to[0] - e.x, Z = to[2] - e.z; const l = Math.sqrt(X * X + Z * Z), k = l < f32(1e-5) ? 0 : 1 / l;
  X = to[0] - (k ? X / l : 0) * .5 - e.x; Z = to[2] - (k ? Z / l : 0) * .5 - e.z; const y = to[1] - e.y; // полблока не долетая
  const a = f32(f32(angle * f32(Math.PI)) / 180), dir = Math.atan2(Z, X), r2 = X * X + Z * Z, r = Math.sqrt(r2), sin = Math.sin(a), cos = Math.cos(a), sx = Math.sin(dir), cx = Math.cos(dir), q = r2 * G / (r * Math.sin(f32(2 * a)) - 2 * y * (cos * cos));
  if (!(q >= 0)) return null; const v0 = Math.sqrt(q); if (v0 > power) return null; const vr = v0 * cos, vy = v0 * sin, n = Math.ceil(r / vr) * 2; let d = 0, was: number[] | null = null;
  if (size) for (let i = 0; i < n - 1; i++) { d += r / n; const p = [e.x + d * cx, e.y + (sin / cos * d - d * d * G / (2 * q * (cos * cos))), e.z + d * sx]; if (was && !clear(was, p)) return null; was = p; }
  const s = f32(.95); return [vr * cx * s, vy * s, vr * sx * s];
  function clear(from: number[], p: number[]) { // isClearTransition
    const D = p.map((v, i) => v - from[i]), len = Math.sqrt(D[0] * D[0] + D[1] * D[1] + D[2] * D[2]), [w, h] = size!, min = Math.min(w, h), steps = Math.ceil(len / min); let c = from;
    for (let i = 0; i < steps; i++) { c = i === steps - 1 ? p : c.map((v, j) => v + D[j] / len * (min * f32(.9))); const B = [c[0] - w / 2, c[1], c[2] - w / 2, c[0] + w / 2, c[1] + h, c[2] + w / 2];
      if (b.memo?.shapes ? b.memo.shapes.hit(B) : bumps(env.get, env.minY, B)) return false; }
    return true;
  }
}
