// Еда: предмет — ко рту и подрагивает (applyEatTransform)
import { RX, RY, RZ, T, type ItemPose } from './pose.ts';

export const food: ItemPose = {}; // со стороны руки обычные
/** side — рука (1 правая, −1 левая) */
export function bite(u: { t: number, n: number }, side: number) {
  const left = u.n - u.t + 1, s = left / u.n, j = 1 - Math.min(1, s) ** 27;
  return T(0, s < .8 ? Math.abs(Math.cos(left / 4 * Math.PI) * .1) : 0, 0).multiply(T(j * .6 * side, j * -.5, 0)).multiply(RY(side * j * 90)).multiply(RX(j * 10)).multiply(RZ(side * j * 30));
}
