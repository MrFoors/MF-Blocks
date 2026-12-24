// Поборник, разбойник и вызыватель (IllagerModel): руки скрещены, у поборника топор виден, когда нападает; разбойник держит, заряжает и целится из арбалета
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { held } from '../../player.ts';
import { wake } from '../../scene.ts';
import { lerp, sparks, state, type MobLook, type Pose, type View } from '../view.ts';
import { bobArms } from '../pose.ts';
import { palm } from './skeleton.ts';

const S = state(() => ({ hand: null as THREE.Group | null, key: '', pull: 0 })), PULLS = 4, LOADED = 512, { PI, sin, cos } = Math;
/** предмет в руке, у арбалета — своя модель, пока заряжает и когда заряжен */
function put(v: View, item: string, model = item) {
  const s = S(v), at = s.hand; if (!at || s.key === model) return; s.key = model;
  held(item, 'thirdperson_righthand', model === item ? undefined : model).o.then(o => { if (s.key === model && s.hand === at) { at.clear(); at.add(o.clone()); wake(); } }).catch(mc.noteErr);
}
const bow = (v: View) => { const p = S(v).pull / 25; put(v, 'crossbow', v.act & PULLS ? 'crossbow_pulling_' + (p >= 1 ? 2 : p >= .58 ? 1 : 0) : v.act & LOADED ? 'crossbow_arrow' : 'crossbow'); };
const take = (v: View) => { const s = S(v); s.hand = palm(v); s.key = ''; };
function stand({ P, a, spd }: Pose, crossed: boolean) {
  const c = cos(a) * spd; P.right_arm.rotation.set(-c, 0, 0); P.left_arm.rotation.set(c, 0, 0); P.right_leg.rotation.set(c * .7, 0, 0); P.left_leg.rotation.set(-c * .7, 0, 0);
  P.hat.visible = false; P.arms.visible = crossed; P.right_arm.visible = P.left_arm.visible = !crossed;
}
export const vindicator: MobLook = {
  layers: () => [{ m: 'vindicator', t: 'illager/vindicator' }], built: v => { take(v); put(v, 'iron_axe'); }, moves: v => !!(v.act & 1),
  pose: (v, p) => {
    stand(p, !(v.act & 1)); if (!(v.act & 1)) return; const { right_arm: r, left_arm: l } = p.P, s = sin(Math.min(1, p.sw) * PI), q = sin((1 - (1 - p.sw) ** 2) * PI); // swingWeaponDown
    r.rotation.set(-1.8849558 + cos(p.age * .09) * .15 + s * 2.2 - q * .4, PI / 20, 0); l.rotation.set(cos(p.age * .19) * .5 + s * 1.2 - q * .4, -PI / 20, 0); bobArms(p);
  },
};
/** вызыватель колдует — руки вверх, из них цветные искры (SpellcasterIllager.tick) */
const SPELLS: Record<number, number[]> = { 512: [.7, .7, .8], 1024: [.4, .3, .35], 2048: [.7, .5, .2] }, spellOf = (v: View) => SPELLS[v.act & 3584];
export const evoker: MobLook = {
  layers: () => [{ m: 'evoker', t: 'illager/evoker' }], moves: v => !!spellOf(v),
  tick: v => { const c = spellOf(v); if (!c || v.dead) return; const a = v.yaw * PI / 180 + cos(v.age * .6662) * .25, { x, y, z } = v.to; for (const s of [.6, -.6]) sparks.magic?.(x + .5 + cos(a) * s, y + .5 + 1.8, z + .5 + sin(a) * s, c); },
  pose: (v, p) => { const c = !!spellOf(v); stand(p, !c); if (!c) return; const { right_arm: r, left_arm: l } = p.P, x = cos(p.age * .6662) * .25; r.position.set(-5, r.position.y, 0); l.position.set(5, l.position.y, 0); r.rotation.set(x, 0, PI * .75); l.rotation.set(x, 0, -PI * .75); },
};
export const pillager: MobLook = {
  layers: () => [{ m: 'pillager', t: 'illager/pillager' }], built: v => { take(v); bow(v); }, moves: v => !!(v.act & PULLS), changed: (v, was) => { if (!(was.act & PULLS)) S(v).pull = 0; bow(v); }, tick: v => { if (v.act & PULLS) { S(v).pull++; bow(v); } },
  pose: (v, p) => {
    stand(p, false); const { head: h, right_arm: r, left_arm: l } = p.P;
    if (v.act & PULLS) { const k = Math.min(1, (S(v).pull + p.pt) / 25); r.rotation.y = -.8; r.rotation.x = -.97079635; l.rotation.y = lerp(k, .4, .85); l.rotation.x = lerp(k, -.97079635, -PI / 2); } // animateCrossbowCharge
    else { r.rotation.y = -.3 + h.rotation.y; l.rotation.y = .6 + h.rotation.y; r.rotation.x = -PI / 2 + h.rotation.x + .1; l.rotation.x = -1.5 + h.rotation.x; } // animateCrossbowHold
  },
};
