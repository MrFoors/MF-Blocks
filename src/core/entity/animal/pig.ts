// Свинья (Pig): в седле едет сама, правят удочкой с морковью.
// ponytail: молния в зомбифицированного пиглина не превращает — молнии нет
import { turn } from '../monster/zombie.ts';
import { f32 } from '../base.ts';
import { getOff, steered } from '../steering.ts';
import { animal, drop, type Kind } from '../mob.ts';
import { breed, followParent, tempt } from '../ai/goal/animal.ts';
import { climate, kindred } from './climate.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, panic, stroll } from '../ai/goal/move.ts';

const SEAT = f32(.86875);
export const pig: Kind = {
  ...animal, ...climate, w: .9, h: .9, eye: .765, baby: [.45, .45, .40625], hp: 10, speed: .25, babyVoice: true, food: /^(carrot|potato|beetroot)$/, loot: [drop('porkchop', 1, 3)],
  goals: b => { float(b); panic(b, 1.25); breed(b, 2); tempt(b, 3, 1.2, /^carrot_on_a_stick$/); tempt(b, 3, 1.2); followParent(b, 4, 1.1); stroll(b, 6); watch(b, 7, 6); idle(b, 8); },
  seat: SEAT, exit: getOff, ridden: steered(() => .25 * .225),
  use: (w, e, item, b) => {
    if (pig.food!.test(item)) return undefined; if (item === 'shears' && e.saddle && !e.rider) { w.env.drop(e, SEAT, 'saddle', 1); e.saddle = false; w.env.sound(e, 'item.saddle.unequip', 1, 1); return 'shear'; }
    if (e.saddle && !e.rider) return 'ride'; if (item === 'saddle' && e.age >= 0 && !e.saddle) { e.saddle = true; w.env.sound(e, 'entity.pig.saddle', 1, 1); b.rnd.double(); return 'fed'; } return null;
  },
  zapped: (w, e) => { if (!w.env.diff()) return; const c = turn(w, e, 'zombified_piglin'); c.keep = true; return true; },
  dies: (w, e) => { if (e.saddle) w.env.drop(e, 0, 'saddle', 1); e.saddle = false; },
  /** вид и седло — как у лошади */ coat: e => [kindred(e), '', '', e.saddle ? 1 : ''].join(':'),
  ate: (w, e) => w.env.sound(e, e.age < 0 ? 'entity.baby_pig.eat' : 'entity.pig.eat', 1, w.pitch(e)),
};
