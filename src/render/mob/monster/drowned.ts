// Утопленник (DrownedModel, DrownedRenderer): второй слой одежды; в воде за целью плывёт лёжа; замахивается трезубцем
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { held } from '../../player.ts';
import { wake } from '../../scene.ts';
import { STAND, lerp, state, type MobLook, type View } from '../view.ts';
import { palm } from './skeleton.ts';
import { zombie } from './zombie.ts';

const { PI, sin } = Math, S = state(() => ({ swim: 0, swimO: 0 }));
/** трезубец или удочка в правой руке, раковина — в левой */
function hold(v: View) {
  v.coat.split(':').forEach((item, i) => { if (!item) return; const at = palm(v, 0, i ? 'left_arm' : 'right_arm'); held(item, i ? 'thirdperson_lefthand' : 'thirdperson_righthand').o.then(o => { at.add(o.clone()); wake(); }).catch(mc.noteErr); });
}
const turn = new THREE.Matrix4(), up = new THREE.Matrix4(), down = new THREE.Matrix4();
export const drowned: MobLook = {
  ...zombie, layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'drowned' + b, t: 'zombie/drowned' + b }, { m: `drowned${b}_outer`, t: 'zombie/drowned_outer_layer' + b }]; }, built: hold,
  tick: v => { const s = S(v); s.swimO = s.swim; s.swim = Math.max(0, Math.min(1, s.swim + (v.act & 512 ? .09 : -.09))); },
  pose: (v, p) => {
    zombie.pose(v, p); const { P, pt, age } = p, s = S(v), k = lerp(pt, s.swimO, s.swim), r = P.right_arm.rotation, l = P.left_arm.rotation;
    if (v.act & 1 && v.coat.startsWith('trident')) { r.x = -PI; r.y = 0; } // THROW_TRIDENT
    if (k > 0) { const q = .35 * sin(.1 * age); r.x = lerp(k, r.x, -PI * .8) + k * q; l.x = lerp(k, l.x, -PI * .8) - k * q; r.z = lerp(k, r.z, -.15); l.z = lerp(k, l.z, .15); P.left_leg.rotation.x -= k * .55 * sin(.1 * age); P.right_leg.rotation.x += k * .55 * sin(.1 * age); }
    const h = v.baby ? .49 : .975; v.inner.matrix.copy(STAND).premultiply(down.makeTranslation(0, -h, 0)).premultiply(turn.makeRotationX(k * (-10 - lerp(pt, v.pitchO, v.pitch)) * PI / 180)).premultiply(up.makeTranslation(0, h, 0)); v.inner.matrixWorldNeedsUpdate = true;
  },
};
