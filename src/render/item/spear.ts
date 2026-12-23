// Копьё (SpearAnimations): держат наперевес, бьют уколом, а не взмахом
import * as THREE from 'three';
import { SPEARS } from '../../core/player/weapons.ts';
import { D, RX, RY, T, around, inOutBack, inOutElastic, inOutExpo, inOutSine, outBack, outCubic, outQuart, part01, type Arms, type ItemPose } from './pose.ts';

export const isSpear = (n: string | null) => !!n && n in SPEARS;
/** наперевес в момент t (UseParams): поднял, покачивается (спешивать уже не может), опускает (не толкает), поднимает обратно (не ранит) */
function lance(name: string, t: number) {
  const s = SPEARS[name], up = s.delay, sway = s.dismount[0] + up, low = s.push[0] + up, back = s.hurt[0] + up, r = part01(t, 0, up), sw = part01(t, sway - 20, sway), bk = part01(t, back - 5, back);
  const k = 2 * Math.sqrt(1 - (sw - 1) ** 2) - 2 * (1 - Math.sqrt(1 - bk * bk));
  return { r, r1: part01(r, 0, .5), r2: part01(r, .5, .8), r3: part01(r, .8, 1), sw, low: outCubic(inOutElastic(part01(t - 20, low - 40, low))), bk, k, slow: Math.sin(t * 19 * D) * k, fast: Math.sin(t * 30 * D) * k };
}
/** отдача: t — тиков после попадания (hitFeedbackAmount) */
const recoil = (t: number) => .4 * (outQuart(part01(t, 1, 3)) - inOutSine(part01(t, 3, 10)));
export const spear: ItemPose = {
  third: (u, { ra, obj, item }) => { // thirdPersonHandUse, thirdPersonUseItem
    if (!isSpear(item)) return; const l = lance(item!, u.t), up = 1 - outBack(1 - l.r), f = recoil(u.hit);
    ra.y -= l.fast * D * l.k; ra.z -= l.slow * D * l.k * .5; ra.x += D * (-40 * l.r1 + 30 * l.r2 - 20 * l.r3 + 20 * l.low + 10 * l.bk + .6 * l.slow * l.k);
    obj.copy(T(0, -f * .4, -.38 * (up - l.bk) + f)).multiply(around(RX(-70 * (l.r - l.bk)), 0, -.03125, .125)).multiply(around(RY(90 * (l.r - l.sw)), 0, 0, .125));
  },
  first: (m, u, item) => { // firstPersonUse
    const l = lance(item, u.t); m.multiply(T(l.r * .15 - l.r3 * .05 - l.sw * .1 + l.slow * .005, -l.r * .075 + l.r2 * .075 + l.fast * .01, l.r1 * .05 - l.r3 * .05 + l.slow * .005))
      .multiply(around(RX(-65 * inOutBack(l.r) - 35 * l.low + 100 * l.bk - .5 * l.fast), 0, .1, 0)).multiply(around(RY(90 * part01(l.r, .5, .55) - 90 * l.sw - 2 * l.slow), .15, 0, 0)).multiply(T(0, -recoil(u.hit), 0));
  },
};
/** просто в руке (thirdPersonHandUse); side: −1 — правая, 1 — левая */
export function carried(arm: THREE.Euler, side: number, { hx, hy }: Pick<Arms, 'hx' | 'hy'>, swim: boolean) {
  arm.y = Math.max(-60 * D, Math.min(60 * D, .1 * side + hy)); arm.x = Math.max(-120 * D, Math.min(30 * D, -Math.PI / 2 + hx + .8 - (swim ? .9599311 : 0)));
}
/** укол со стороны (STAB: thirdPersonAttackHand, thirdPersonAttackItem); by — поворот тела, который руки не повторяют */
export function thrust3(ra: THREE.Euler, la: THREE.Euler, obj: THREE.Matrix4, by: number, sw: number) {
  const at = part01(sw, .05, .2) ** 2, re = inOutExpo(part01(sw, .4, 1)); ra.y -= by; la.y -= by; la.x -= by; ra.x += (90 * inOutSine(part01(sw, 0, .05)) - 120 * at + 30 * re) * D;
  obj.copy(T(0, -.125, .125)).multiply(RX(-70 * (at - re))).multiply(T(0, .125, -.125)).multiply(T(0, .38 * (at - re), 0));
}
/** укол от первого лица (firstPersonAttack) */
export function thrust1(m: THREE.Matrix4, sw: number) {
  const s = inOutSine(part01(sw, 0, .05)), q = outBack(part01(sw, .05, .2)), e = inOutExpo(part01(sw, .4, 1)); m.multiply(T(.1 * (s - q), -.075 * (s - e), .65 * (s - q))).multiply(RX(-70 * (s - e))).multiply(T(0, 0, -.25 * (e - q)));
}
