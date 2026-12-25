// Общие позы: четвероногие, двуногие, паучьи (QuadrupedModel, HumanoidModel, AnimationUtils)
import type { Pose, View } from './view.ts';
const { PI, cos, sin } = Math;

/** QuadrupedModel, CreeperModel: ноги накрест */
export function quadruped(_v: View, { P, a, spd }: Pose) {
  const c = cos(a) * 1.4 * spd; P.right_hind_leg.rotation.x = P.left_front_leg.rotation.x = c; P.left_hind_leg.rotation.x = P.right_front_leg.rotation.x = -c;
}
/** ноги и руки двуногого при ходьбе */
export function humanoid({ P, a, spd, sit }: Pose) {
  const c = cos(a) * 1.4 * spd, arm = cos(a) * spd; P.right_leg.rotation.set(c, .005, .005); P.left_leg.rotation.set(-c, -.005, -.005); P.right_arm.rotation.x = -arm; P.left_arm.rotation.x = arm; if (sit) riding(P);
}
/** сидит в лодке (HumanoidModel.setupAnim, isPassenger; IllagerModel — так же) */
export function riding(P: Pose['P']) { for (const [n, k] of [['right', 1], ['left', -1]] as const) { P[n + '_arm']?.rotation.set((P[n + '_arm']?.rotation.x ?? 0) - PI / 5, 0, 0); P[n + '_leg'].rotation.set(-1.4137167, k * PI / 10, k * .07853982); } }
/** AnimationUtils.swingWeaponDown: замах оружием сверху */
export function chop({ P, sw, age }: Pose) {
  const s = sin(Math.min(1, sw) * PI), q = sin((1 - (1 - sw) ** 2) * PI); P.right_arm.rotation.set(-1.8849558 + cos(age * .09) * .15 + s * 2.2 - q * .4, PI / 20, 0); P.left_arm.rotation.set(cos(age * .19) * .5 + s * 1.2 - q * .4, -PI / 20, 0);
}
/** AnimationUtils.bobArms: руки чуть покачиваются */
export function bobArms({ P, age }: Pose) {
  const z = cos(age * .09) * .05 + .05, x = sin(age * .067) * .05, r = P.right_arm.rotation, l = P.left_arm.rotation; r.z += z; r.x += x; l.z -= z; l.x -= x;
}
/** SilverfishModel, EndermiteModel: тело извивается; k — размах поворота и сдвига */
export function wriggle({ P, age }: Pose, n: number, turn: number, shift: number) {
  for (let i = 0; i < n; i++) { const p = P['segment' + i], q = age * .9 + i * .15 * PI; p.rotation.y = cos(q) * PI * turn * (1 + Math.abs(i - 2)); p.position.x = sin(q) * PI * shift * Math.abs(i - 2); }
}
