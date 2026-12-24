// Вихрь (BreezeModel, BreezeRenderer): палочки и голова крутятся по кадрам, вокруг — прозрачный ветер с бегущей картинкой, глаза светятся; скользит — летят крошки
import { sparks, state, type MobLook } from '../view.ts';
import { blow } from '../skins.ts';
import { play } from '../anim.ts';

const SHOOTS = 512, INHALES = 1024, SLIDES = 2048, JUMPS = 4096, POSE: Record<number, string> = { [SHOOTS]: 'breeze_shoot', [INHALES]: 'breeze_inhale', [SLIDES]: 'breeze_slide', [JUMPS]: 'breeze_jump' };
const S = state(() => ({ /** когда началась поза; когда перестал скользить (возраст) */ since: 0, back: -1e9 }));
export const breeze: MobLook = {
  layers: () => [{ m: 'breeze', t: 'breeze/breeze' }, { m: 'breeze_eyes', t: 'breeze/breeze_eyes', glow: true }, { m: 'breeze_wind', t: 'breeze/breeze_wind', wind: true }], moves: () => true,
  changed: (v, was) => { if ((was.act & 7680) === (v.act & 7680)) return; const s = S(v); s.since = v.age; if (was.act & SLIDES) s.back = v.age; },
  tick: v => { if (v.dead || v.act & JUMPS && v.age - S(v).since > 5) return; const n = v.act & SLIDES ? 20 : v.act & JUMPS ? 3 : 1; for (let i = 0; i < n; i++) sparks.scuff?.(v.to.x + .5, v.to.y + .5, v.to.z + .5); },
  frame: blow,
  pose: (v, p) => {
    const s = S(v), k = v.act & 7680, sec = (p.age - s.since) / 20; p.P.head.rotation.set(0, 0, 0); play(p, 'breeze_idle', p.age / 20); if (k) play(p, POSE[k], Math.max(0, sec)); const b = (p.age - s.back) / 20; if (!(k & SLIDES) && b >= 0 && b < 1) play(p, 'breeze_slide_back', b);
  },
};
