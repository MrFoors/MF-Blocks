// Подзорная труба: рука подносит её к глазу (HumanoidModel, SPYGLASS); от первого лица руки не видно
import type { ItemPose } from './pose.ts';

export const spyglass: ItemPose = {
  third: (u, { ra, la, hx, hy, crouch }) => { const arm = u.off ? la : ra; arm.x = Math.max(-2.4, Math.min(3.3, hx - 1.9198622 - (crouch ? Math.PI / 12 : 0))); arm.y = hy + (u.off ? 1 : -1) * Math.PI / 12; },
};
