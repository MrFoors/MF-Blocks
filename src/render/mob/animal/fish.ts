// Рыбы (CodRenderer, SalmonRenderer, TropicalFishRenderer, PufferfishRenderer): виляют хвостом, на суше лежат на боку
import * as THREE from 'three';
import { PATTERNS } from '../../../core/entity/animal/fish.ts';
import { dye } from '../skins.ts';
import { STAND, T, sparks, state, type MobLook, type View } from '../view.ts';

const { sin, cos } = Math, D = Math.PI / 180, M = THREE.Matrix4, S = state(() => ({ dry: false }));
const wag = (tail: string, quick: number, wide: [number, number], side: number[]): Pick<MobLook, 'tick' | 'moves' | 'pose'> => ({
  tick: v => { S(v).dry = !sparks.wet?.(v.to.x + .5, v.to.y + .6, v.to.z + .5); }, moves: () => true,
  pose: (v, { P, age }) => { // setupRotations и setupAnim: на суше чаще и шире
    const dry = S(v).dry, q = .6 * age * (dry ? quick : 1), k = quick > 1 && dry ? 1.3 : 1; P[tail].rotation.y = -wide[+dry] * sin(q);
    const m = v.inner.matrix.makeRotationY(k * 4.3 * sin(q) * D); if (dry) m.multiply(T(side[0], side[1], side[2])).multiply(new M().makeRotationZ(Math.PI / 2)); m.multiply(STAND); v.inner.matrixWorldNeedsUpdate = true;
  },
});
export const cod: MobLook = { layers: () => [{ m: 'cod', t: 'fish/cod' }], ...wag('tail_fin', 1, [.45, .675], [.1, .1, -.1]) };
export const salmon: MobLook = { layers: v => [{ m: 'salmon' + (v.coat === 'small' || v.coat === 'large' ? '_' + v.coat : ''), t: 'fish/salmon' }], size: v => ({ small: .5, large: 1.5 } as Record<string, number>)[v.coat] ?? 1, ...wag('body_back', 1.7, [.25, .325], [.2, .1, 0]) };
export const tropical_fish: MobLook = {
  layers: v => { const n = Math.max(0, PATTERNS.indexOf(v.coat.split(':')[0])), m = n < 6 ? 'tropical_small' : 'tropical_large', t = n < 6 ? 'fish/tropical_a' : 'fish/tropical_b'; return [{ m, t, dye: 'body' }, { m: m + '_pattern', t: `${t}_pattern_${n % 6 + 1}`, dye: 'pattern' }]; },
  dress: v => { const [, body, pattern] = v.coat.split(':'); for (const [m, s, k] of v.dyed) m.material = dye(s, (k === 'body' ? body : pattern) || 'white', true)[v.red]; }, ...wag('tail', 1, [.45, .675], [.2, .1, 0]),
};
export const pufferfish: MobLook = {
  layers: v => [{ m: 'puffer_' + (v.coat || 0), t: 'fish/pufferfish' }], size: (v: Pick<View, 'coat'>) => [.5, .7, 1][+v.coat || 0], moves: () => true,
  pose: (v, { P, age }) => { const z = -.2 + .4 * sin(age * .2), r = P.right_blue_fin ?? P.right_fin, l = P.left_blue_fin ?? P.left_fin; if (r) r.rotation.z = z; if (l) l.rotation.z = -z; v.inner.matrix.copy(T(0, cos(age * .05) * .08, 0)).multiply(STAND); v.inner.matrixWorldNeedsUpdate = true; },
};
