// Эндермит (Endermite): живёт 2 минуты
import { monster, type Kind } from '../mob.ts';
import { melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, stroll } from '../ai/goal/move.ts';
import { avenge, player } from '../ai/goal/target.ts';

/** общее с чешуйницей: мелкий, шагов не слышно */
export const bug = { ...monster, w: .4, h: .3, eye: .13, hp: 8, swims: true, speed: .25, worm: true, loot: [] };
export const endermite: Kind = {
  ...bug, hit: 2, xp: 3,
  goals: b => { float(b); melee(b, 2); stroll(b, 3); watch(b, 7, 8); idle(b, 8); avenge(b, 1, true); player(b, 2); },
  tick: (w, e) => { e.life = (e.life ?? 0) + 1; if (e.life >= 2400) w.remove(e); },
};
