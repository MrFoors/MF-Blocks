// Дельфин (DolphinModel, DolphinCarryingItemLayer): изгибается на плаву, предмет держит на носу
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { dropObj } from '../../ents.ts';
import { wake } from '../../scene.ts';
import { lerp, state, type MobLook, type View } from '../view.ts';

const { cos, abs, PI } = Math, D = PI / 180, S = state(() => ({ nose: null as THREE.Group | null, item: '' }));
function hold(v: View) {
  const s = S(v), g = s.nose; if (!g || s.item === v.coat) return; const item = s.item = v.coat; g.clear(); if (!item) return;
  dropObj(item, 'ground').then(o => { if (s.nose !== g || s.item !== item) return; o.position.y -= o.userData.lift ?? 0; g.add(o); wake(); }).catch(mc.noteErr);
}
const goes = (v: View) => (v.to.x - v.from.x) ** 2 + (v.to.z - v.from.z) ** 2 > 1e-7;
export const dolphin: MobLook = {
  layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'dolphin' + b, t: 'dolphin/dolphin' + b }]; }, moves: goes, built: v => { const s = S(v), g = s.nose = new THREE.Group(); g.matrixAutoUpdate = false; v.inner.add(g); s.item = ''; hold(v); }, changed: hold,
  pose: (v, { P, pt, age }) => {
    const { body: B, tail: T, tail_fin: F, head: H } = P, pitch = lerp(pt, v.pitchO, v.pitch); let dy = lerp(pt, v.headO, v.head) - lerp(pt, v.yawO, v.yaw); dy = ((dy + 180) % 360 + 360) % 360 - 180;
    if (H) H.rotation.set(H.userData.base[3], H.userData.base[4], H.userData.base[5]); B.rotation.x = pitch * D; B.rotation.y = dy * D;
    if (goes(v)) { const c = cos(age * .3); B.rotation.x += -.05 - .05 * c; T.rotation.x = -.1 * c; F.rotation.x = -.2 * c; }
    const n = S(v).nose; if (n) { const a = abs(pitch) / 60; n.matrix.makeScale(16, 16, 16).multiply(new THREE.Matrix4().makeTranslation(0, pitch < 0 ? 1 - a * .5 : 1 + a * .8, -1 + a * (pitch < 0 ? .5 : .2))); n.matrixWorldNeedsUpdate = true; }
  },
};
