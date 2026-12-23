// Житель (VillagerRenderer, VillagerProfessionLayer, VillagerModel): одежда по биому, поверх — профессия и камешек уровня на поясе; качает головой; спит
import * as THREE from 'three';
import { STAND, T, type Layer, type MobLook, type View } from '../view.ts';

/** у чьей картинки своя шапка (villager.hat в её .mcmeta): под полной шапкой мастера шапку одежды не видно, под неполной — видно, если та сама не полная */
const FULL = /^(farmer|fisherman|fletcher|librarian|shepherd)$/, PART = /^butcher$/, COLD = /^(desert|snow)$/;
const GEM = ['stone', 'iron', 'gold', 'emerald', 'diamond'], NO = 4096, { PI, sin, cos } = Math;
/** куда кровать головой: сторона и поворот (sleepDirectionToRotation) */
const SIDE: Record<string, [number, number, number]> = { south: [0, 1, 90], west: [-1, 0, 0], north: [0, -1, 270], east: [1, 0, 180] };
const look = (v: View) => v.coat.split(':');

export const villager: MobLook = {
  layers: v => {
    const [type, job, rank] = look(v), over = (m: string, t: string, n: number): Layer => ({ m, t: 'villager/' + t, over: n });
    if (v.baby) return [over('villager_baby', 'villager_baby', 0), over('villager_baby', 'baby/' + type, 1)];
    const hat = !FULL.test(job) && !(PART.test(job) && COLD.test(type)), l = [over('villager', 'villager', 0), over(hat ? 'villager' : 'villager_no_hat', 'type/' + type, 1)];
    if (job !== 'none') { l.push(over('villager', 'profession/' + job, 2)); if (job !== 'nitwit') l.push(over('villager', 'profession_level/' + GEM[Math.max(1, Math.min(5, +rank)) - 1], 3)); }
    return l;
  },
  pose: (v, { P, a, spd, age }) => {
    if (v.act & NO) { P.head.rotation.z = .3 * sin(.45 * age); P.head.rotation.x = .4; }
    P.right_leg.rotation.x = cos(a) * 1.4 * spd * .5; P.left_leg.rotation.x = cos(a + PI) * 1.4 * spd * .5;
    const bed = SIDE[look(v)[3]], m = v.inner.matrix, D = PI / 180, h = (v.baby ? .63 : 1.62) - .1; v.inner.matrixWorldNeedsUpdate = true; if (!bed) { m.copy(STAND); return; }
    v.obj.rotation.y = 0; m.copy(T(-bed[0] * h, 0, -bed[1] * h)).multiply(new THREE.Matrix4().makeRotationY(bed[2] * D)).multiply(new THREE.Matrix4().makeRotationZ(PI / 2)).multiply(new THREE.Matrix4().makeRotationY(270 * D)).multiply(STAND); // LivingEntityRenderer.setupRotations: лежит на спине
  },
  moves: v => !!(v.act & NO),
};
