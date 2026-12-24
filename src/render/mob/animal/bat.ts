// Летучая мышь (BatModel): машет крыльями или висит — по кадрам
import type { MobLook } from '../view.ts';
import { play } from '../anim.ts';

export const bat: MobLook = {
  layers: () => [{ m: 'bat', t: 'bat/bat' }], moves: v => !(v.act & 64),
  pose: (v, p) => { const r = p.P.head.rotation; r.x = 0; if (!(v.act & 64)) r.y = 0; play(p, v.act & 64 ? 'bat_rest' : 'bat_fly', p.age / 20); },
};
