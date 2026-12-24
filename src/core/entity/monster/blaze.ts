// Ифрит (Blaze): взлетает к цели и бросает по три огненных шара; вода его ранит
import { dims, f32, type Ent } from '../base.ts';
import { drop, monster, type Kind } from '../mob.ts';
import { LOOK, MOVE, state, type Brain } from '../ai/brain.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { stroll } from '../ai/goal/move.ts';
import { avenge, player } from '../ai/goal/target.ts';
import { PT } from '../ai/path.ts';

const S = state(() => ({ /** горит — сейчас бросит; насколько выше глаз терпит цель и через сколько тиков передумает */ hot: false, high: f32(.5), wait: 0 }));
/** BlazeAttackGoal: разгорелся на 3 секунды, три шара, 5 секунд отдыха; вблизи бьёт */
function attack(b: Brain, prio: number) {
  const { e, env, rnd: r } = b, s = S(b); let step = 0, wait = 0, lost = 0; const can = () => !!b.enemy(), go = (t: Ent) => b.aimAt([t.x, t.y, t.z], 1);
  b.goal(prio, MOVE | LOOK, {
    every: true, can, go: can, start: () => { step = 0; }, stop: () => { s.hot = false; lost = 0; },
    tick: () => {
      wait--; const t = b.enemy(); if (!t) return; const see = b.see(t), d = b.far(t); lost = see ? 0 : lost + 1;
      if (d < 4) { if (!see) return; if (wait <= 0) { wait = 20; env.strike(e, t); } go(t); }
      else if (d < b.range * b.range && see) {
        const x = t.x - e.x, y = t.y + f32(dims(t)[1]) * .5 - (e.y + dims(e)[1] * .5), z = t.z - e.z;
        if (wait <= 0) {
          if (++step === 1) { wait = 60; s.hot = true; } else if (step <= 4) wait = 6; else { wait = 100; step = 0; s.hot = false; }
          if (step > 1) { const k = Math.sqrt(Math.sqrt(d)) * .5; env.sound(e, 'entity.blaze.shoot', 2, (env.random() - env.random()) * .2 + 1); const X = r.tri(x, 2.297 * k); env.spit(e, [e.x, e.y + dims(e)[1] * .5 + .5, e.z], [X, y, r.tri(z, 2.297 * k)]); }
        }
        b.watch(t, 10, 10);
      } else if (lost < 5) go(t);
    },
  });
}
export const blaze: Kind = {
  ...monster, w: .6, h: 1.8, eye: f32(1.53), hp: 20, xp: 10, speed: f32(.23), range: 48, hit: 6, swims: false, noFall: true, fireproof: true, shines: true, loot: [drop('blaze_rod', 0, 1, { player: true })],
  malus: { [PT.WATER]: -1, [PT.LAVA]: 8, [PT.NEAR_FIRE]: 0, [PT.FIRE]: 0 }, goals: b => { attack(b, 4); stroll(b, 7, 1, 0); watch(b, 8, 8); idle(b, 8); avenge(b, 1, true); player(b, 2); },
  wake: (_w, e) => { if (!e.onGround && e.vy < 0) e.vy *= .6; }, // падает медленно
  think: b => { const { e } = b, s = S(b); if (--s.wait <= 0) { s.wait = 100; s.high = f32(b.rnd.tri(.5, 6.891)); } const t = b.enemy(); if (t && b.eyesOf(t) > e.y + b.eye + s.high) e.vy += (f32(.3) - e.vy) * f32(.3); },
  live: (w, e) => { if (w.rained(e)) w.hurt(e, 1, { fall: true }); }, act: (_e, b) => S(b).hot ? 2 : 0,
};
