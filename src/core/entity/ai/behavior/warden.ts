// Поведения хранителя (behavior/warden): вылез из земли, ушёл в неё, принюхивается, ревёт, идёт на шум, бьёт звуком сквозь стены
import type { Ent } from '../../base.ts';
import { f32 } from '../../base.ts';
import { dist2, foot, type Brain } from '../brain.ts';
import { lasting, mindOf, now, onCell, onEnt, once, type Act } from '../mind.ts';
import { DIGS, EMERGES, ROARS, S, SNIFFS, anger, angryAt, canTarget, charge, disturb, pose, say } from '../../monster/warden.ts';

const RISE = 134, SINK = 100, SNIFF = 84, ROAR = 84, BOOM = 60, BOOM_WAIT = 34, near = (b: Brain, o: Ent, w: number, h: number) => { const n = now(b, o) ?? o, { e } = b; return (n.x - e.x) ** 2 + (n.z - e.z) ** 2 < w * w && (n.y - e.y) ** 2 < h * h; };
/** Emerging */
export const emerge = (b: Brain) => lasting(b, ['emerging', '!walk'], { min: RISE, keep: () => true, start: () => { pose(b, EMERGES); say(b, 'emerge', 5, 1); }, stop: () => { if (S(b).pose === EMERGES) pose(b, 0); } });
/** Digging: ушёл в землю — его больше нет; в воде пропадает сразу */
export const dig = (b: Brain) => { const { e, env } = b; return lasting(b, ['!target', '!walk'], { min: SINK, can: () => e.onGround || e.water > 0 || e.lava > 0, keep: () => !e.removed, start: () => { if (e.onGround) { pose(b, DIGS); say(b, 'dig', 5, 1); } else { say(b, 'agitated', 5, 1); env.remove(e); } }, stop: () => { if (!e.removed) env.remove(e); } }); };
/** SetRoarTarget: разозлился — пора реветь */
export const provoke = (b: Brain) => once(b, ['!roar', '!target'], (_t, m) => { const o = angryAt(b); if (!o || !canTarget(b, o)) return false; m.set('roar', o); m.forget('lost'); return true; });
/** SetWardenLookTarget: смотрит туда, где шумело */
export const heed = (b: Brain) => once(b, ['!target'], (_t, m) => { const o = m.get('roar'), c = o ? foot(now(b, o) ?? o) : m.get('trail'); if (c) m.set('look', onCell(c)); return !!c; });
/** TryToSniff */
export const scent = (b: Brain) => once(b, ['!sniffCd', 'close', '!trail'], (_t, m) => { m.set('sniffing', true); m.setFor('sniffCd', true, m.lvl.int(101) + 100); m.forget('walk'); pose(b, SNIFFS); return true; });
/** Sniffing: принюхался — знает, где ближний; ближе 6 блоков — ещё и злится */
export const sniff = (b: Brain) => lasting(b, ['sniffing', '!target', '!walk'], { min: SNIFF, keep: () => true, start: () => say(b, 'sniff', 5, 1), stop: () => {
  const m = mindOf(b), o = m.get('close'); if (S(b).pose === SNIFFS) pose(b, 0); m.forget('sniffing'); if (!o || !canTarget(b, o)) return; if (near(b, o, 6, 20)) anger(b, o); if (!m.has('trail')) disturb(b, foot(now(b, o) ?? o));
} });
/** GoToTargetLocation: идёт на шум — к клетке рядом с ним */
export const track = (b: Brain, close: number, speed: number) => once(b, ['trail', '!target', '!walk'], (_t, m) => {
  const c = m.get('trail')!, [x, y, z] = b.cell(); if ((c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2 < close * close) return true;
  const i = m.lvl.int(3) - 1, k = m.lvl.int(3) - 1, to = onCell([c[0] + i, c[1], c[2] + k]); m.set('look', to); m.set('walk', { to, speed: f32(speed), near: close }); return true;
});
/** Roar: ревёт — и нападает */
export const roar = (b: Brain) => lasting(b, ['roar', '!target'], {
  min: ROAR, keep: () => true, start: () => { const m = mindOf(b), o = m.get('roar')!; m.setFor('roarWait', true, 25); m.forget('walk'); m.set('look', onEnt(b, o)); pose(b, ROARS); anger(b, o, 20, false); },
  tick: () => { const m = mindOf(b); if (m.has('roarWait') || m.has('roarRest')) return; m.setFor('roarRest', true, ROAR - 25); say(b, 'roar', 3, 1); },
  stop: () => { const m = mindOf(b), o = m.get('roar'); if (S(b).pose === ROARS) pose(b, 0); if (o) charge(b, o); m.forget('roar'); },
});
/** SonicBoom: набирает звук 34 тика и бьёт — сквозь стены, щит и броню; до 15 блоков вбок и 20 вверх */
export function boom(b: Brain): Act {
  const { e, env } = b;
  return lasting(b, ['target', '!boomCd'], {
    min: BOOM, can: () => near(b, mindOf(b).get('target')!, 15, 20), keep: () => true, start: () => { const m = mindOf(b); m.setFor('cool', true, BOOM); m.setFor('boomWait', true, BOOM_WAIT); S(b).booms++; say(b, 'sonic_charge', 3, 1); },
    tick: () => {
      const m = mindOf(b), o = m.get('target'), p = o && (now(b, o) ?? o); if (p) b.lookAt(p.x, p.y, p.z); if (m.has('boomWait') || m.has('boomRest')) return; m.setFor('boomRest', true, BOOM - BOOM_WAIT);
      if (!o || !p || !canTarget(b, o) || !near(b, o, 15, 20)) return; const at = [e.x, e.y + f32(1.6), e.z], d = [p.x - at[0], b.eyesOf(p) - at[1], p.z - at[2]], l = Math.sqrt(dist2({ x: d[0], y: d[1], z: d[2] }, 0, 0, 0));
      say(b, 'sonic_boom', 3, 1); env.sonic(e, p, at, d.map(v => l < f32(1e-5) ? 0 : v / l), Math.floor(l) + 7);
    },
    stop: () => mindOf(b).setFor('boomCd', true, 40),
  });
}
