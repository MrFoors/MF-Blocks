// Лук: обе руки вперёд по взгляду (BOW_AND_ARROW)
import { T, drawn, type ItemPose } from './pose.ts';

export const bow: ItemPose = {
  both: true, models: ['bow_pulling_0', 'bow_pulling_1', 'bow_pulling_2'], model: u => 'bow_pulling_' + (u.t * .05 >= .9 ? 2 : u.t * .05 >= .65 ? 1 : 0),
  third: (_u, { ra, la, hx, hy }) => { ra.y = -.1 + hy; la.y = .1 + hy + .4; ra.x = la.x = -Math.PI / 2 + hx; },
  first: (m, u) => drawn(m, T(-.2785682, .18344387, .15731531), -13.935, 35.3, u.t, Math.min(1, ((u.t / 20) ** 2 + u.t / 20 * 2) / 3)),
};
