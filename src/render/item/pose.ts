// Как предмет выглядит в руке, когда им заняты: какая модель, поза со стороны и от первого лица. Каждый предмет — в своём файле, список — poses.ts;
// сама рука, взмах и тело — ../player.ts
import * as THREE from 'three';

/** чем занята рука (client/item): t — тиков, с долями; off — в левой руке; loaded — арбалет заряжен; cast — удочка заброшена */
export type Use = { kind: 'bow' | 'crossbow' | 'trident', t: number } | { kind: 'spear', t: number, /** тиков, как копьё кого-то задело */ hit: number } | { kind: 'loaded' } | { kind: 'cast' } | { kind: 'bundle' } | { kind: 'brush', t: number } | { kind: 'eat', t: number, /** тиков всего */ n: number, off: boolean } | { kind: 'shield' | 'spyglass', t: number, off: boolean } | { kind: 'horn', t: number } | null;
export type Busy = NonNullable<Use>;
/** руки со стороны: ra — правая, la — левая; hx, hy — голова; obj — предмет в правой руке */
export type Arms = { ra: THREE.Euler, la: THREE.Euler, hx: number, hy: number, obj: THREE.Matrix4, item: string | null, /** присел */ crouch: boolean };
export type ItemPose = {
  /** модель, пока рука занята (items/bow.json…) */ model?: (u: any) => string | undefined, /** все такие модели — загрузить заранее */ models?: string[],
  /** держит двумя руками (вторая от первого лица не видна) */ both?: boolean, /** со стороны (HumanoidModel, ArmPose) */ third?: (u: any, a: Arms) => void, /** от первого лица (FirstPersonHandsAndItemsRenderer) */ first?: (m: THREE.Matrix4, u: any, item: string) => void,
};
export const D = Math.PI / 180, lerp = (a: number, x: number, y: number) => x + a * (y - x);
export const M = () => new THREE.Matrix4(), T = (x: number, y: number, z: number) => M().makeTranslation(x, y, z), RX = (d: number) => M().makeRotationX(d * D), RY = (d: number) => M().makeRotationY(d * D), RZ = (d: number) => M().makeRotationZ(d * D);
/** поворот вокруг точки (PoseStack.rotateAround) */
export const around = (r: THREE.Matrix4, x: number, y: number, z: number) => T(x, y, z).multiply(r).multiply(T(-x, -y, -z));
/** натянутый лук или арбалет от первого лица: дрожит и тянется вперёд; k — натяжение 0…1 */
export function drawn(m: THREE.Matrix4, at: THREE.Matrix4, tilt: number, turn: number, t: number, k: number) {
  const shake = k > .1 ? Math.sin((t - .1) * 1.3) * (k - .1) * .004 : 0; m.multiply(at).multiply(RX(tilt)).multiply(RY(turn)).multiply(RZ(-9.785)).multiply(T(0, shake, k * .04)).multiply(M().makeScale(1, 1, 1 + k * .2)).multiply(RY(-45));
}
// кривые игры (Ease)
export const part01 = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a))), inOutSine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2, outBack = (x: number) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2,
  outCubic = (x: number) => 1 - (1 - x) ** 3, outQuart = (x: number) => 1 - (1 - x) ** 4, inOutBack = (x: number) => x < .5 ? 2 * x * x * (7.189819 * x - 2.5949094) : ((2 * x - 2) ** 2 * (3.5949094 * (2 * x - 2) + 2.5949094) + 2) / 2,
  inOutElastic = (x: number) => { if (x <= 0 || x >= 1) return x; const s = Math.sin((20 * x - 11.125) * Math.PI * 4 / 9); return x < .5 ? -(2 ** (20 * x - 10) * s) / 2 : 2 ** (-20 * x + 10) * s / 2 + 1; },
  inOutExpo = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x < .5 ? 2 ** (20 * x - 10) / 2 : (2 - 2 ** (-20 * x + 10)) / 2;
