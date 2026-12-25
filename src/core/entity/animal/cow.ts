// Корова (Cow): даёт молоко
import { f32 } from '../base.ts';
import { animal, drop, type Kind } from '../mob.ts';
import type { Brain } from '../ai/brain.ts';
import { breed, followParent, tempt } from '../ai/goal/animal.ts';
import { climate } from './climate.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, panic, stroll } from '../ai/goal/move.ts';

/** общее с муумкой (AbstractCow) */
export const cowLike = {
  ...animal, w: .9, h: 1.4, eye: 1.3, baby: [.45, .7, .69], hp: 10, vol: .4, speed: f32(.2), food: /^wheat$/, loot: [drop('leather', 0, 2), drop('beef', 1, 3)],
  goals: (b: Brain) => { float(b); panic(b, 2); breed(b, 2); tempt(b, 3, 1.25); followParent(b, 4, 1.25); stroll(b, 6); watch(b, 7, 6); idle(b, 8); },
};
export const cow: Kind = {
  ...cowLike, ...climate,
  use: (w, e, item) => { if (item !== 'bucket' || e.age < 0) return; w.env.sound(e, 'entity.cow.milk', 1, 1); return 'milk'; },
};
