// Муумка (MushroomCow): грибной суп в миску; постригли — стала коровой, с неё упали грибы
import type { Kind, Mob } from '../mob.ts';
import { cow, cowLike } from './cow.ts';

/** в старых сохранениях и сценах цвет не записан — рыжая */
const hue = (e: Mob) => e.color === 'brown' ? 'brown' : 'red';
export const mooshroom: Kind = {
  ...cowLike, voice: 'cow', likes: 'mycelium',
  hatch: (_w, e) => { e.color = 'red'; },
  child: (_w, a, b, r) => ({ color: hue(a) === hue(b) && r.int(1024) === 0 ? hue(a) === 'brown' ? 'red' : 'brown' : hue(r.int(2) ? a : b) }), // раз в тысячу — другого цвета
  use: (w, e, item, b) => {
    if (e.age < 0) return;
    if (item === 'bowl') { w.env.sound(e, 'entity.mooshroom.milk', 1, 1); return 'stew'; }
    if (item !== 'shears') return cow.use!(w, e, item, b);
    w.env.sound(e, 'entity.mooshroom.shear', 1, 1); w.remove(e); const c = w.born('cow', e.x, e.y, e.z); // MushroomCow.shear → convertTo
    Object.assign(c, { yaw: e.yaw, rot: e.rot, pitch: e.pitch, hp: e.hp, vx: e.vx, vy: e.vy, vz: e.vz, onGround: e.onGround, love: e.love, age: e.age, leash: e.leash });
    w.env.puff(e.x, e.y + e.tall! / 2, e.z); for (let i = 0; i < 5; i++) w.env.drop(c, c.tall!, hue(e) + '_mushroom', 1); return 'shear';
  },
  coat: hue, zapped: (w, e, fresh) => { if (fresh) { e.color = hue(e) === 'red' ? 'brown' : 'red'; w.env.sound(e, 'entity.mooshroom.convert', 2, 1); w.changed.add(e); } return true; },
};
