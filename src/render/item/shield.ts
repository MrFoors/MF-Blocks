// Щит: рука перед собой (poseBlockingArm)
import type { ItemPose } from './pose.ts';

const c = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), { PI } = Math;
export const shield: ItemPose = {
  models: ['shield_blocking'], model: () => 'shield_blocking',
  third: (u, { ra, la, hx, hy }) => { const arm = u.off ? la : ra, k = u.off ? 1 : -1; arm.x += PI / 10 - .9424779 + c(hx, -PI * 4 / 9, .43633232); arm.y = k * PI / 6 + c(hy, -PI / 6, PI / 6); },
};
