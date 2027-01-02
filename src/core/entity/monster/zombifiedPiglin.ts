// Зомбифицированный пиглин (ZombifiedPiglin): не трогает, пока не ударят, — тогда злится весь отряд рядом. ponytail: копья (1 из 20) у него нет, всегда золотой меч
import { f32 } from '../base.ts';
import { drop, tone, type Kind } from '../mob.ts';
import { state } from '../ai/brain.ts';
import { atPlayer, isAngry, updateAnger } from '../ai/anger.ts';
import { melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { axe } from '../ai/goal/raid.ts';
import { stroll } from '../ai/goal/move.ts';
import { avenge, player } from '../ai/goal/target.ts';
import { PT } from '../ai/path.ts';
import { turtleEggs, zombie } from './zombie.ts';

const S = state(() => ({ /** через сколько тиков зарычит; позовёт своих */ growl: 0, call: 0 }));
export const zombified_piglin: Kind = {
  ...zombie, tick: undefined, eye: 1.79, baby: [.49, .98, .78], undead: false, fireproof: true, hit: 8, malus: { [PT.LAVA]: 8 }, loot: [drop('rotten_flesh', 0, 1), drop('gold_nugget', 0, 1), drop('gold_ingot', 1, 1, { player: true, chance: .025 })],
  goals: b => { turtleEggs(b, 4); watch(b, 8, 8); idle(b, 8); melee(b, 2, { arms: true }); stroll(b, 7); avenge(b, 1, true); player(b, 2, () => false, () => atPlayer(b)); axe(b); },
  target: (b, v, was) => { if (v === null || was !== null) return; const s = S(b); s.growl = b.rnd.int(21); s.call = 80 + b.rnd.int(41); },
  think: b => { // customServerAiStep
    const s = S(b), { e, env, rnd: r } = b, mad = isAngry(b); b.bonus = mad && !(e.age < 0) ? .05 : 0;
    if (mad && s.growl > 0 && --s.growl === 0) env.sound(e, 'entity.zombified_piglin.angry', 2, f32(tone(e, r) * f32(1.8)));
    updateAnger(b); const t = b.enemy(); if (!t) return; if (s.call > 0) { s.call--; return; } if (b.see(t)) env.alert(e, b.foe!, b.range); s.call = 80 + r.int(41);
  },
  sound: (_e, b, what) => 'zombified_piglin.' + (what === 'ambient' && isAngry(b) ? 'angry' : what),
};
