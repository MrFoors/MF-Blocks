// Паук (Spider) и пещерный паук (CaveSpider): лезут по стенам, на свету спокойны
import { f32 } from '../base.ts';
import { drop, monster, type Kind } from '../mob.ts';
import { leap, melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, stroll } from '../ai/goal/move.ts';
import { avenge, player, prey } from '../ai/goal/target.ts';

export const spider: Kind = {
  ...monster, w: 1.4, h: .9, eye: .65, hp: 16, swims: true, climbs: true, speed: f32(.3), loot: [drop('string', 0, 2), drop('spider_eye', -1, 1, { player: true })],
  goals: b => {
    const light = () => b.magic() >= .5;
    float(b); leap(b, 3); melee(b, 4, { always: true, quit: () => light() && b.rnd.int(100) === 0 }); stroll(b, 5, .8); watch(b, 6, 8); idle(b, 6);
    avenge(b, 1); player(b, 2, light); prey(b, 3, /^iron_golem$/, true, 5, light);
  },
  tick: (_w, e, b) => { b.climbing = !!e.hcol; },
};
export const cave_spider: Kind = {
  ...spider, w: .7, h: .5, eye: .45, hp: 12, hit: 2, bane: { id: 'poison', ticks: [0, 0, 140, 300] },
  goals: b => {
    const light = () => b.magic() >= .5;
    float(b); leap(b, 3); melee(b, 4, { always: true, quit: () => light() && b.rnd.int(100) === 0 }); stroll(b, 5); watch(b, 6, 8); idle(b, 6);
    avenge(b, 1); player(b, 2, light); prey(b, 3, /^iron_golem$/, true, 5, light);
  },
};
