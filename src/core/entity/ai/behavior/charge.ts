// Рывок наутилуса (ChargeAttack): несётся по прямой в то место, где была цель; задел живого — ранит, отбрасывает и отдыхает
import { f32, type Ent } from '../../base.ts';
import type { Brain } from '../brain.ts';
import { mcos, msin } from '../../../mth.ts';
import { lasting, mindOf, now, type Act } from '../mind.ts';

export function charge(b: Brain, o: { rest: number, speed: number, force: number, /** дальше стольких блоков от начала не несётся */ far: number, /** цель дальше — бросает */ sight: number, dmg: number, sound: string, /** на кого можно напасть */ may: (o: Ent) => boolean }): Act {
  const { e, env } = b, v = f32(o.speed); let dir = [0, 0, 0], from = [0, 0, 0]; const foe = () => { const t = mindOf(b).get('target'); return t && now(b, t); };
  const keep = () => { const t = foe(); return !!t && !e.tame && (e.x - from[0]) ** 2 + (e.y - from[1]) ** 2 + (e.z - from[2]) ** 2 < o.far ** 2 && b.far(t) < o.sight ** 2 && b.see(t) && !mindOf(b).has('chargeCd'); };
  const stop = () => { const m = mindOf(b); m.set('chargeCd', o.rest); m.forget('target'); };
  return lasting(b, ['!chargeCd', 'target'], {
    keep, stop,
    start: () => { const t = foe(); if (!t) return; from = [e.x, e.y, e.z]; const d = [t.x - e.x, t.y - e.y, t.z - e.z], l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); dir = d.map(q => l < f32(1e-5) ? 0 : q / l * v); if (keep()) env.sound(e, o.sound, 1, 1); },
    tick: () => {
      b.face(foe()!, 360); [e.vx, e.vy, e.vz] = dir;
      const hit = env.living(e, 0).find(q => o.may(q) && b.see(q)); if (!hit) return; const a = f32(e.rot * f32(Math.PI / 180));
      env.ram(e, hit, o.dmg, f32(Math.max(f32(.2), Math.min(2, f32(v * f32(b.m.speed)))) * o.force), [msin(a), -mcos(a)], true); e.vx *= .6; e.vz *= .6; stop();
    },
  });
}
