// Серный куб (SulfurCubeRenderer, SulfurCubeInnerLayer): прозрачная оболочка, внутри ядро или проглоченный блок; пустой плющится на прыжке, с блоком — нет; фитиль — мигает и раздувается
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { defaultState } from '../../../core/world/blocks.ts';
import { meshes } from '../../ents.ts';
import { wake } from '../../scene.ts';
import { T, attach, lerp, sparks, state, type MobLook, type View } from '../view.ts';
import { cube, squish } from './cubemob.ts';

const M = THREE.Matrix4, A = new M(), S = state(() => ({ /** белый сейчас */ white: false })), block = (v: Pick<View, 'coat'>) => v.coat.split(':')[1] ?? '', fuse = (v: View) => v.act >> 8;
/** блок внутри */
function fill(v: View) {
  const id = block(v), at = v.inner, old = at.getObjectByName('belly'); if (old) at.remove(old); if (!id) return;
  Promise.resolve(mc.template(defaultState(id))).then(t => {
    if (!t || block(v) !== id || at.getObjectByName('belly')) return; const o = meshes(t); o.name = 'belly'; o.traverse(q => { const m = q as THREE.Mesh; if (m.isMesh) { m.userData.own = m.material; m.renderOrder = -1; } });
    attach(at, o, new M().makeRotationX(Math.PI), T(0, -.018, 0)); S(v).white = false; wake();
  }).catch(mc.noteErr);
}
const PALE = new THREE.MeshBasicMaterial({ color: 0xffffff }), base = cube(.6, (x, y, z) => sparks.goo?.(x, y, z, 'minecraft:sulfur'), .999);
export const sulfur_cube: MobLook = {
  ...base, moves: v => base.moves!(v) || fuse(v) > 0, built: fill, changed: (v, was) => { if (v.coat !== was.coat) fill(v); },
  layers: v => { const s = v.baby ? '_small' : '', t = 'sulfur_cube/sulfur_cube_'; return [...block(v) ? [] : [{ m: `sulfur_cube${s}_inner`, t: t + 'inner' + s }], { m: 'sulfur_cube' + s, t: t + 'outer' + s, veil: true }]; },
  pose: (v, { pt }) => { // scale, applySizeAndSquish
    const q = squish(v), n = parseInt(v.coat) || 1, sq = block(v) ? 0 : lerp(pt, q.sqO, q.sq), w = 1 / (sq / (n * .5 + 1) + 1), left = fuse(v), f = left ? left - pt : 0, swell = f > 0 && f < 10 ? 1 + (1 - f / 10) ** 4 * .3 : 1, k = v.baby ? 1 : .5;
    v.inner.matrix.makeScale(-1, -1, 1).multiply(A.makeScale(.999, .999, .999)).multiply(A.makeTranslation(0, .001, 0)).multiply(A.makeScale(w * n * swell, n / w * swell, w * n * swell)).multiply(A.makeScale(k, k, k)).multiply(A.makeTranslation(0, (v.baby ? 1.24 : .98) - 1 / 16 - 1.501, 0)).multiply(A.makeScale(1 / 16, 1 / 16, 1 / 16));
    const s = S(v), on = f > 0 && Math.trunc(f / 5) % 2 === 0, o = v.inner.getObjectByName('belly'); if (on !== s.white && o) { s.white = on; o.traverse(q => { const m = q as THREE.Mesh; if (m.isMesh) m.material = on ? PALE : m.userData.own; }); }
  },
};
