// Житель (VillagerRenderer, VillagerProfessionLayer, VillagerModel): одежда по биому, поверх — профессия и камешек уровня на поясе; качает головой; спит
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { held } from '../../player.ts';
import { wake } from '../../scene.ts';
import { STAND, T, attach, type Layer, type MobLook, type View } from '../view.ts';

/** у чьей картинки своя шапка (villager.hat в её .mcmeta): под полной шапкой мастера шапку одежды не видно, под неполной — видно, если та сама не полная */
const FULL = /^(farmer|fisherman|fletcher|librarian|shepherd)$/, PART = /^butcher$/, COLD = /^(desert|snow)$/;
const GEM = ['stone', 'iron', 'gold', 'emerald', 'diamond'], NO = 4096, { PI, sin, cos } = Math;
/** куда кровать головой: сторона и поворот (sleepDirectionToRotation) */
const SIDE: Record<string, [number, number, number]> = { south: [0, 1, 90], west: [-1, 0, 0], north: [0, -1, 270], east: [1, 0, 180] };
const look = (v: View) => v.coat.split(':', 4);
/** товар в руках, пока показывает (CrossedArmsItemLayer): пятое поле окраса — предмет */
export function ware(v: View) {
  const arms = v.parts.arms, was = arms?.getObjectByName('ware'), s = v.coat.split(':').slice(4).join(':'); if (!arms) return; if (was) arms.remove(was); if (!s) { wake(); return; }
  const it = JSON.parse(s), M = THREE.Matrix4, n = mc.fromComp(it.id.replace('minecraft:', ''), it.components ?? null); Promise.all([held(n, 'ground').o, mc.itemDisplay(n, 'ground')]).then(([o, d]: [THREE.Object3D, any]) => {
    if (v.parts.arms !== arms || v.coat.split(':').slice(4).join(':') !== s || arms.getObjectByName('ware')) return; const g = new THREE.Group(), c = o.clone(); g.name = 'ware'; c.position.y = (d.translation?.[1] ?? 0) / 16; g.add(c); // модель для земли приподнята — тут как в display
    attach(arms, g, new M().makeRotationX(.75), new M().makeScale(1.07, 1.07, 1.07), T(0, .13, -.34), new M().makeRotationX(PI)); wake();
  }).catch(mc.noteErr);
}

/** одежда и профессия поверх (VillagerProfessionLayer); kind — villager или zombie_villager */
export const dress = (kind: string) => (v: View): Layer[] => {
    const [type, job, rank] = look(v), over = (m: string, t: string, n: number): Layer => ({ m: m.replace('villager', kind), t: kind + '/' + t, over: n });
    if (v.baby) return [over('villager_baby', kind + '_baby', 0), over('villager_baby', 'baby/' + type, 1)];
    const hat = !FULL.test(job) && !(PART.test(job) && COLD.test(type)), l = [over('villager', kind, 0), over(hat ? 'villager' : 'villager_no_hat', 'type/' + type, 1)];
    if (job !== 'none') { l.push(over('villager', 'profession/' + job, 2)); if (job !== 'nitwit') l.push(over('villager', 'profession_level/' + GEM[Math.max(1, Math.min(5, +rank)) - 1], 3)); }
    return l;
};
export const villager: MobLook = {
  layers: dress('villager'),
  pose: (v, { P, a, spd, age }) => {
    if (v.act & NO) { P.head.rotation.z = .3 * sin(.45 * age); P.head.rotation.x = .4; }
    P.right_leg.rotation.x = cos(a) * 1.4 * spd * .5; P.left_leg.rotation.x = cos(a + PI) * 1.4 * spd * .5;
    const bed = SIDE[look(v)[3]], m = v.inner.matrix, D = PI / 180, h = (v.baby ? .63 : 1.62) - .1; v.inner.matrixWorldNeedsUpdate = true; if (!bed) { m.copy(STAND); return; }
    v.obj.rotation.y = 0; m.copy(T(-bed[0] * h, 0, -bed[1] * h)).multiply(new THREE.Matrix4().makeRotationY(bed[2] * D)).multiply(new THREE.Matrix4().makeRotationZ(PI / 2)).multiply(new THREE.Matrix4().makeRotationY(270 * D)).multiply(STAND); // LivingEntityRenderer.setupRotations: лежит на спине
  },
  moves: v => !!(v.act & NO), built: ware, changed: (v, was) => { if (v.coat !== was.coat) ware(v); },
};
