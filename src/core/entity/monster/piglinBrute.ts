// Пиглин-громила (PiglinBrute, PiglinBruteAi): золота не берёт и не боится, на игрока нападает всегда; держится дома — где появился
import type { Brain } from '../ai/brain.ts';
import type { Kind } from '../mob.ts';
import { gate, mindOf, nothing, type Plan } from '../ai/mind.ts';
import { idleSensor, living, prey } from '../ai/sensor.ts';
import { attack, chase, giveUp, strike } from '../ai/behavior/fight.ts';
import { greet, kind, lookAt, lookOut, visit } from '../ai/behavior/look.ts';
import { doors } from '../ai/behavior/place.ts';
import { stroll, strollAround, strollTo, walkOut } from '../ai/behavior/walk.ts';
import { born, outside, think } from './hoglin.ts';
import { NEMESIS, arms, calmDown, fury, kinfolk, pigman, retaliate, rots, who } from './piglin.ts';

const target = (b: Brain) => fury(b) ?? mindOf(b).get('prey') ?? mindOf(b).get('nemesis');
const plan = (b: Brain): Plan => ({
  sensors: [living(b), prey(b), idleSensor(), idleSensor(), { rate: 20, run: () => { const m = mindOf(b); m.set('nemesis', m.get('seen')?.first(o => NEMESIS.test((o as any).type))); kinfolk(b); } }],
  needs: { fight: 'target' }, day: [[0, 'idle']], first: [['fight', ['target']], ['idle', []]],
  acts: [
    ['core', [[0, lookOut(b)], [1, walkOut(b)], [2, doors(b)], [3, calmDown(b)]]],
    ['idle', [
      [10, attack(b, () => target(b))], [11, gate(b, [], [[lookAt(b, kind('player')), 1], [lookAt(b, kind('piglin')), 1], [lookAt(b, kind('piglin_brute')), 1], [lookAt(b, () => true), 1], [nothing(b, 30, 60), 1]])],
      [12, gate(b, [], [[stroll(b, .6), 2], [visit(b, kind('piglin'), .6, 2), 2], [visit(b, kind('piglin_brute'), .6, 2), 2], [strollTo(b, 'home', .6, 2, 100), 2], [strollAround(b, 'home', .6, 5), 2], [nothing(b, 30, 60), 1]])], [13, greet(b, kind('player'), 4)]]],
    ['fight', [[10, giveUp(b, o => target(b)?.id !== o.id)], [11, chase(b, 1)], [12, strike(b, 20, () => true, o => b.env.strike(b.e, o))]]],
  ],
});
export const piglin_brute: Kind = {
  ...pigman, hp: 50, range: 12, hit: 13 /* 7 и золотой топор */, xp: 20, begin: born(plan), hatch: (_w, e) => { e.carry = 'golden_axe'; e.mem = { home: [Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)] }; },
  think: b => {
    const m = think(b), was = m.doing, growl = () => { if (m.doing === 'fight') b.env.say(b.e, 'entity.piglin_brute.angry'); }; m.choose(); if (m.doing !== was) growl(); b.angry = m.has('target'); if (m.lvl.float() < .0125) growl(); rots(b);
  },
  hurt: (_e, by, b, harm) => { const ok = harm(), o = ok && mindOf(b) && who(b, by); if (o && !/^piglin/.test((o as any).type ?? '')) retaliate(b, o); return ok; },
  sound: (_e, b, what) => what === 'ambient' && !mindOf(b)?.busy('idle') ? '' : 'piglin_brute.' + what, dies: arms, act: (_e, b) => mindOf(b) && outside(b) ? 64 : 0,
};
