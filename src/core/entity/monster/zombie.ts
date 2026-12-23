// Зомби (Zombie) и кадавр (Husk). ponytail: кадавр в воде не становится зомби
import { f32 } from '../base.ts';
import { drop, monster, type Kind } from '../mob.ts';
import { JUMP, MOVE, type Brain } from '../ai/brain.ts';
import { melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { stroll } from '../ai/goal/move.ts';
import { avenge, nobody, player, prey } from '../ai/goal/target.ts';

/** ZombieAttackTurtleEggGoal: яиц черепах не топчет — ищет впустую, но случайное тратит */
function turtleEggs(b: Brain, prio: number) { let next = 0; b.goal(prio, MOVE | JUMP, { can: () => { if (next > 0) next--; else next = Math.ceil((200 + b.rnd.int(200)) / 2); return false; }, go: () => false }); }

export const zombie: Kind = {
  ...monster, w: .6, h: 1.95, eye: 1.74, hp: 20, armor: 2, swims: false, gills: true, undead: true, ignites: true, speed: f32(.23), range: 35, hit: 3,
  loot: [drop('rotten_flesh', 0, 2), drop('iron_ingot|carrot|potato', 1, 1, { player: true, chance: .025 })],
  goals: b => { turtleEggs(b, 4); watch(b, 8, 8); idle(b, 8); melee(b, 3, { arms: true }); stroll(b, 7); avenge(b, 1, true); player(b, 2); prey(b, 3, /^villager$/, false); nobody(b, 3); nobody(b, 5); },
};
export const husk: Kind = { ...zombie, undead: false, bane: { id: 'hunger', ticks: [0, 0, 140, 280] } };
