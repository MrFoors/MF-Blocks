// Курица (Chicken): падает медленно, несёт яйца
import { animal, drop, shaky, type Kind } from '../mob.ts';
import { breed, followParent, tempt } from '../ai/goal/animal.ts';
import { climate, kindred } from './climate.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, panic, stroll } from '../ai/goal/move.ts';
import { PT } from '../ai/path.ts';

/** яйцо — по виду курицы (CHICKEN_LAY); из брошенного выходит цыплёнок того же вида (ItemComponents CHICKEN_VARIANT) */
const EGG: Record<string, string> = { temperate: 'egg', warm: 'brown_egg', cold: 'blue_egg' };
export const eggKin = (egg: string) => Object.keys(EGG).find(k => EGG[k] === egg) ?? 'temperate';
export const chicken: Kind = {
  ...animal, ...climate, w: .4, h: .7, eye: .644, baby: [.3, .4, .28125], hp: 4, noFall: true, speed: .25, babyVoice: true, malus: { ...animal.malus, [PT.WATER]: 0 },
  food: /^(wheat|melon|pumpkin|beetroot|torchflower)_seeds$|^pitcher_pod$/, loot: [drop('feather', 0, 2), drop('chicken', 1, 1)],
  goals: b => { float(b); panic(b, 1.4); breed(b, 2); tempt(b, 3, 1); followParent(b, 4, 1.1); stroll(b, 6); watch(b, 7, 6); idle(b, 8); },
  live: (w, e, b) => { // Chicken.aiStep
    if (!e.onGround && e.vy < 0) e.vy *= .6;
    if (e.hp > 0 && e.age >= 0 && !e.jockey && --e.egg <= 0) { w.env.drop(e, 0, EGG[kindred(e)], 1); w.env.sound(e, 'entity.chicken.egg', 1, shaky(b.rnd)); e.egg = b.rnd.int(6000) + 6000; }
  },
};
