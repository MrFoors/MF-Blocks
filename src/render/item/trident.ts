// Трезубец: рука назад над плечом (THROW_TRIDENT)
import { M, RX, RY, RZ, T, type ItemPose } from './pose.ts';

export const trident: ItemPose = {
  models: ['trident_throwing'], model: () => 'trident_throwing', third: (_u, { ra }) => { ra.x = (ra.x + Math.PI / 10) - Math.PI; }, // x · 0.5 − π
  first: (m, u) => { const k = Math.min(1, u.t / 10); m.multiply(T(-.5, .7, .1)).multiply(RX(-55)).multiply(RY(35.3)).multiply(RZ(-9.785)).multiply(T(0, k > .1 ? Math.sin((u.t - .1) * 1.3) * (k - .1) * .004 : 0, k * .2)).multiply(M().makeScale(1, 1, 1 + k * .2)).multiply(RY(-45)); },
};
