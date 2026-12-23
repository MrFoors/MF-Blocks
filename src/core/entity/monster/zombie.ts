// Зомби (Zombie) и кадавр (Husk). ponytail: кадавр в воде не становится зомби
import { f32, nm } from '../base.ts';
import { drop, monster, type Kind } from '../mob.ts';
import { JUMP, MOVE, dist2, type Brain } from '../ai/brain.ts';
import type { Path } from '../ai/path.ts';
import { melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { stroll } from '../ai/goal/move.ts';
import { avenge, nobody, player, prey } from '../ai/goal/target.ts';

/** ZombieAttackTurtleEggGoal: яиц черепах не топчет — ищет впустую, но случайное тратит */
function turtleEggs(b: Brain, prio: number) { let next = 0; b.goal(prio, MOVE | JUMP, { can: () => { if (next > 0) next--; else next = Math.ceil((200 + b.rnd.int(200)) / 2); return false; }, go: () => false }); }
/** MoveThroughVillageGoal: ночью идёт по деревне от одного занятого места (кровати, рабочего блока, колокола) к другому. ponytail: двери ломать не умеет */
function prowl(b: Brain, prio: number) {
  const { env } = b, seen: string[] = []; let to = [0, 0, 0], path: Path | null = null; const near = (d: number) => dist2(b.e, to[0] + .5, to[1] + .5, to[2] + .5) < d * d;
  const spot = (c: number[]) => env.places.near(c, 10, () => true, 'taken').find(p => !seen.includes(p.at.join()))?.at;
  b.goal(prio, MOVE, {
    can: () => {
      if (seen.length > 15) seen.shift(); const c = b.cell(); if (!env.night() || env.places.far(c) > 6) return false;
      const p = b.pick(15, 7, true, q => { const s = env.places.village(q) && spot(q); return s ? -((s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2 + (s[2] - c[2]) ** 2) : -Infinity; }), s = p && spot(p); if (!s) return false;
      to = s; b.doors = false; path = b.create(s, 0); b.doors = true; // дальше в игре он так и считает двери проходимыми: стоит у закрытой
      if (!path) { const q = b.toward(s[0] + .5 - b.e.x, s[2] + .5 - b.e.z, 10, 7); if (!q) return false; b.doors = false; path = b.create(q, 0); b.doors = true; }
      const door = path?.nodes.find(n => /(?<!iron)_door$/.test(nm(env.get(n.x, n.y + 1, n.z)))); if (door) path = b.create([door.x, door.y, door.z], 0); return !!path;
    },
    go: () => !b.done() && !near(b.e.wide! * 2 + 4), start: () => { b.walkOn(path, 1); }, stop: () => { if (b.done() || near(4)) seen.push(to.join()); },
  });
}

export const zombie: Kind = {
  ...monster, w: .6, h: 1.95, eye: 1.74, hp: 20, armor: 2, swims: false, gills: true, undead: true, ignites: true, speed: f32(.23), range: 35, hit: 3,
  loot: [drop('rotten_flesh', 0, 2), drop('iron_ingot|carrot|potato', 1, 1, { player: true, chance: .025 })],
  goals: b => { turtleEggs(b, 4); watch(b, 8, 8); idle(b, 8); melee(b, 3, { arms: true }); prowl(b, 6); stroll(b, 7); avenge(b, 1, true); player(b, 2); prey(b, 3, /^villager$/, false); prey(b, 3, /^iron_golem$/); nobody(b, 5); },
};
export const husk: Kind = { ...zombie, undead: false, bane: { id: 'hunger', ticks: [0, 0, 140, 280] } };
