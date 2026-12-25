// Огненный шар гаста (LargeFireball): летит как маленький, но взрывается с огнём; ударил по нему — летит, куда смотришь
import { f32 } from '../base.ts';
import { small_fireball } from './smallFireball.ts';
import type { Throw } from './throw.ts';

export const fireball: Throw = { ...small_fireball, dmg: 6, hit: (w, e) => { w.env.boom?.(e, 1); } };
export const BALL = { small_fireball: f32(.3125), fireball: 1, dragon_fireball: 1, wither_skull: f32(.3125) };
export type Ball = keyof typeof BALL;
