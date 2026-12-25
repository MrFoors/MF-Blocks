// Череп иссушителя (WitherSkull): летит, как огненный шар, но не горит; взрывается слабо. Синий — медленный, зато пробивает почти всё
import { f32 } from '../base.ts';
import { small_fireball } from './smallFireball.ts';
import type { Throw } from './throw.ts';

export const wither_skull: Throw = { ...small_fireball, dmg: 8, burns: false, speed: e => small_fireball.speed!(e, e.blue ? f32(.73) : undefined), hit: (w, e) => { w.env.boom?.(e, 1, false); } };
