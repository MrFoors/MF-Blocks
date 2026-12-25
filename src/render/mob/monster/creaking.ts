// Скрипун (CreakingModel): ходит рывками, бьёт, вздрагивает от удара, дёргается перед смертью – по кадрам из игры; глаза горят, когда проснулся
import { state, type MobLook } from '../view.ts';
import { play } from '../anim.ts';

const SHAKE = 64, MOVES = 128, ACTIVE = 256, TORN = 512, S = state(() => ({ /** с какого возраста: удар, дрожь, смерть; сколько ударов было */ hit: -1e9, shake: -1e9, torn: -1e9, hits: 0, was: 0, /** глаза мигают, когда мигнут снова */ lit: false, next: 0 }));
export const creaking: MobLook = {
  layers: v => [{ m: 'creaking', t: 'creaking/creaking' }, ...((v.act & TORN ? S(v).lit : v.act & ACTIVE) ? [{ m: 'creaking_eyes', t: 'creaking/creaking_eyes', glow: true }] : [])], ahead: [{ m: 'creaking_eyes', t: 'creaking/creaking_eyes', glow: true }],
  stride: () => 25, top: 3, moves: v => { const s = S(v); return !!(v.act & (SHAKE | TORN)) || v.age - s.hit < 16; },
  tick: v => {
    const s = S(v), on = (n: number) => v.act & n && !(s.was & n); if (v.hits !== s.hits) { s.hits = v.hits; s.hit = v.age; } if (on(SHAKE)) s.shake = v.age; if (on(TORN)) { s.torn = v.age; s.next = 0; } s.was = v.act;
    if (v.act & TORN) { const t = v.age - s.torn; if (t > s.next) { const [a, b] = s.lit ? [2, 8] : [t / 4, t / 2]; s.next = t + a + Math.floor(Math.random() * (b - a + 1)); s.lit = !s.lit; } } // checkEyeBlink
  },
  pose: (v, p) => {
    const s = S(v), a = (n: string, t: number, long: number) => { if (p.age - t < long) play(p, 'creaking_' + n, Math.max(0, p.age - t) / 20); }; if (v.act & MOVES) play(p, 'creaking_walk', p.pos * .05, Math.min(1, p.spd));
    a('attack', s.hit, 15); a('invulnerable', s.shake, 8); if (v.act & TORN) a('death', s.torn, 1e9);
  },
};
