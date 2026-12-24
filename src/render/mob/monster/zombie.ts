// Зомби, кадавр и зомби-житель: руки вперёд (AnimationUtils.animateZombieArms)
import type { MobLook, Pose, View } from '../view.ts';
import { dress } from '../npc/villager.ts';
import { ears } from './piglin.ts';
import { sword } from './skeleton.ts';
import { bobArms, humanoid } from '../pose.ts';

const { PI, sin } = Math;
function pose(v: View, p: Pose) {
  humanoid(p); const s = sin(Math.min(1, p.sw) * PI), q = sin((1 - (1 - p.sw) ** 2) * PI), x = -PI / (v.act & 1 ? 1.5 : 2.25) + s * 1.2 - q * .4, y = .1 - s * .6;
  p.P.right_arm.rotation.set(x, -y, 0); p.P.left_arm.rotation.set(x, y, 0); bobArms(p);
}
export const zombie: MobLook = { layers: v => [v.baby ? { m: 'zombie_baby', t: 'zombie/zombie_baby' } : { m: 'zombie', t: 'zombie/zombie' }], pose, moves: () => true, shakes: true };
export const husk: MobLook = { ...zombie, layers: v => [v.baby ? { m: 'husk_baby', t: 'zombie/husk_baby' } : { m: 'husk', t: 'zombie/husk' }] };
export const zombie_villager: MobLook = { ...zombie, layers: dress('zombie_villager') };
/** AbstractPiglinModel: уши качаются; в руке золотой меч */
export const zombified_piglin: MobLook = {
  ...zombie, layers: v => [v.baby ? { m: 'zombified_piglin_baby', t: 'piglin/zombified_piglin_baby' } : { m: 'zombified_piglin', t: 'piglin/zombified_piglin' }], built: sword('golden_sword'),
  pose: (v, p) => { pose(v, p); ears(v, p); },
};
