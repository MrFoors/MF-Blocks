// Огненный шар дракона (DragonFireball): летит, как у гаста, но не жжёт и не взрывается — оставляет облако дыхания под тем, кто ближе 4 блоков
import { box, f32 } from '../base.ts';
import { cloud } from './areaEffectCloud.ts';
import { small_fireball } from './smallFireball.ts';
import type { Throw } from './throw.ts';

export const dragon_fireball: Throw = {
  ...small_fireball, dmg: undefined, taps: false, burns: false,
  hit: (w, e) => {
    const a = box(e); let at = [e.x, e.y, e.z]; for (const t of w.env.near?.([a[0] - 4, a[1] - 2, a[2] - 4, a[3] + 4, a[4] + 2, a[5] + 4]) ?? []) if ((t.x - e.x) ** 2 + (t.y - e.y) ** 2 + (t.z - e.z) ** 2 < 16) { at = [t.x, t.y, t.z]; break; }
    w.env.sound?.(e, 'entity.dragon_fireball.explode', 1, Math.random() * .1 + .9); w.env.spew?.(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)); cloud(w, e.own, at, 3, 600, 1, f32(f32(7 - 3) / 600));
  },
};
