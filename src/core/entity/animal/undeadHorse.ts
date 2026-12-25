// Лошадь-скелет (SkeletonHorse) и зомби-лошадь (ZombieHorse): всё — от лошади (horse.ts). Скелет: дикой не занимаются, под водой ходит по дну и всадника не сбрасывает.
// Зомби: корм – красный гриб, приручается верхом, днём горит (конская броня спасает). Маленькие не растут.
// ponytail: грозы в мире нет – ловушки со скелетами нет, поэтому лошади-скелету негде стать приручённой; зомби с копьём на зомби-лошади сам не появляется
import { f32 } from '../base.ts';
import { drop, type Kind, type Mob } from '../mob.ts';
import { fluidOf } from '../../world/fluid.ts';
import { eyeH } from '../kinds.ts';
import { tempt } from '../ai/goal/animal.ts';
import { float } from '../ai/goal/move.ts';
import type { Brain } from '../ai/brain.ts';
import { feed, genLeap, mad, ordinary, size, steed } from './horse.ts';

const SHROOM: Record<string, number[]> = { red_mushroom: [3, 0, 3] }, undead = { ...steed, ...size(1.6, 1.52, .7), seat: 1.31875, gills: true, ageless: 'slow' as const, child: () => ({}) };
/** глаза под водой */
export const under = (e: Mob, b: Brain) => { const h = e.y + eyeH(e), f = fluidOf(b.env.get(Math.floor(e.x), Math.floor(h), Math.floor(e.z)) ?? undefined); return f?.t === 'water' && h < Math.floor(h) + (f.src ? 1 : f.a / 9); };
export const skeleton_horse: Kind = {
  ...undead, hp: 15, speed: f32(.2), wade: f32(.96), swims: false, sinksRidden: true, loot: [drop('bone', 0, 2)], goals: ordinary,
  hatch: (w, e) => { e.leap = genLeap(w.env.random); }, use: (w, e, item, b) => e.tame ? steed.use!(w, e, item, b) : null,
  sound: (e, b, what) => 'skeleton_horse.' + what + (what === 'ambient' && under(e, b) ? '_water' : ''),
};
export const zombie_horse: Kind = {
  ...undead, hp: 25, undead: true, loot: [drop('rotten_flesh', 2, 3)],
  goals: b => { ordinary(b); float(b); tempt(b, 3, 1.25, /^red_mushroom$/); },
  hatch: (w, e) => { const R = w.env.random, more = (k: number) => R() * k + R() * k + R() * k; e.leap = .5 + more(.06666666666666667); e.speed = (9 + more(1)) / f32(42.16); },
  use: (w, e, item, b) => { if (e.rider) return null; if (SHROOM[item]) return feed(w, e, b, item, SHROOM, /^$/) ? 'fed' : null; if (item && !e.tame) { mad(w, e, b); return 'sit'; } return steed.use!(w, e, /^(saddle|shears|\w+_horse_armor)$/.test(item) ? item : '', b); },
};
