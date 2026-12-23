// Зомби и кадавр: руки вперёд (AnimationUtils.animateZombieArms)
import type { MobLook, Pose, View } from '../view.ts';
import { bobArms, humanoid } from '../pose.ts';

const { PI, sin } = Math;
function pose(v: View, p: Pose) {
  humanoid(p); const s = sin(Math.min(1, p.sw) * PI), q = sin((1 - (1 - p.sw) ** 2) * PI), x = -PI / (v.act & 1 ? 1.5 : 2.25) + s * 1.2 - q * .4, y = .1 - s * .6;
  p.P.right_arm.rotation.set(x, -y, 0); p.P.left_arm.rotation.set(x, y, 0); bobArms(p);
}
export const zombie: MobLook = { layers: () => [{ m: 'zombie', t: 'zombie/zombie' }], pose, moves: () => true };
export const husk: MobLook = { ...zombie, layers: () => [{ m: 'husk', t: 'zombie/husk' }] };
