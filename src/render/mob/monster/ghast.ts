// Гаст (GhastModel): щупальца качаются, перед выстрелом раскрывает рот
import type { MobLook } from '../view.ts';

export const ghast: MobLook = {
  layers: v => [{ m: 'ghast', t: v.act & 512 ? 'ghast/ghast_shooting' : 'ghast/ghast' }], ahead: [{ m: 'ghast', t: 'ghast/ghast_shooting' }], moves: () => true,
  pose: (_v, { P, age }) => { for (let i = 0; i < 9; i++) if (P['tentacle' + i]) P['tentacle' + i].rotation.x = .2 * Math.sin(age * .3 + i) + .4; },
};
