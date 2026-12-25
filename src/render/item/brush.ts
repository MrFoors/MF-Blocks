// Кисть: качается вправо-влево, два взмаха за 10 тиков (applyBrushTransform; HumanoidModel, BRUSH)
import { RX, RY, T, type ItemPose } from './pose.ts';

export const brush: ItemPose = {
  third: (_u, { ra }) => { ra.x = ra.x * .5 - Math.PI / 5; ra.y = 0; },
  first: (m, u) => { m.multiply(T(-.25, .22, .35)).multiply(RX(-80)).multiply(RY(90)).multiply(RX(-15 + 75 * Math.cos((u.t / 10 - .1) * 4 * Math.PI))); },
};
