// Кролик (RabbitModel): прыжок и наклон головы — по кадрам
import { state, type MobLook } from '../view.ts';
import { play } from '../anim.ts';

const HOP = 64, S = state(() => ({ /** прыжков показано; тик прыжка (−1 — нет); с какого возраста прыгает и наклоняет голову (−1 — нет); тиков до наклона */ seen: 0, t: -1, hop: -1, tilt: -1, wait: 180 + Math.random() * 40 | 0 }));
export const rabbit: MobLook = {
  layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'rabbit' + b, t: `rabbit/rabbit_${v.coat || 'brown'}${b}` }]; },
  tick: v => { // setupAnimationStates
    const s = S(v), on = v.act & HOP; if (on !== s.seen) { s.seen = on; s.t = 0; s.hop = -1; }
    if (s.wait <= 0) { s.wait = 180 + Math.random() * 40 | 0; s.tilt = v.age; } else if (s.t > 0) { if (s.hop < 0) s.hop = v.age; s.tilt = -1; } else { s.wait--; s.hop = -1; }
    if (s.t >= 0 && ++s.t > 15) s.t = -1; if (s.tilt >= 0 && v.age - s.tilt > 80) s.tilt = -1;
  },
  moves: v => { const s = S(v); return s.t >= 0 || s.hop >= 0 || s.tilt >= 0; },
  pose: (v, p) => { const s = S(v), b = v.baby ? '_baby' : ''; if (s.hop >= 0) play(p, `rabbit${b}_hop`, Math.max(0, p.age - s.hop) / 20); if (s.tilt >= 0) { p.P.head.rotation.x = p.P.head.userData.base[3]; p.P.head.rotation.y = p.P.head.userData.base[4]; play(p, `rabbit${b}_tilt`, Math.max(0, p.age - s.tilt) / 20); } },
};
