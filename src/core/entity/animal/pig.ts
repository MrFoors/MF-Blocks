// Свинья (Pig)
import { animal, drop, type Kind } from '../mob.ts';
import { breed, followParent, tempt } from '../ai/goal/animal.ts';
import { climate } from './climate.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, panic, stroll } from '../ai/goal/move.ts';

export const pig: Kind = {
  ...animal, ...climate, w: .9, h: .9, eye: .765, baby: [.45, .45, .40625], hp: 10, speed: .25, babyVoice: true, food: /^(carrot|potato|beetroot|carrot_on_a_stick)$/, loot: [drop('porkchop', 1, 3)],
  goals: b => { float(b); panic(b, 1.25); breed(b, 2); tempt(b, 3, 1.2); followParent(b, 4, 1.1); stroll(b, 6); watch(b, 7, 6); idle(b, 8); },
  ate: (w, e) => w.env.sound(e, e.age < 0 ? 'entity.baby_pig.eat' : 'entity.pig.eat', 1, w.pitch(e)),
};
