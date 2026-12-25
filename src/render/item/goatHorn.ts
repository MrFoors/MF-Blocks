// Козий рог: поднесён ко рту (HumanoidModel, TOOT_HORN)
import type { ItemPose } from './pose.ts';

export const goatHorn: ItemPose = {
  models: ['tooting_goat_horn'], model: () => 'tooting_goat_horn', first: () => { },
  third: (_u, { ra, hx, hy }) => { ra.x = Math.max(-1.2, Math.min(1.2, hx)) - 1.4835298; ra.y = hy - Math.PI / 6; },
};
