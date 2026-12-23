// Слизень (SlimeRenderer: тело с глазами и прозрачная оболочка) и лавовый куб (MagmaCubeModel: 8 пластов разъезжаются): плющатся и вытягиваются на прыжке.
// ponytail: лавовый куб в темноте не светится — добавить, когда мобам понадобится свой свет
import * as THREE from 'three';
import { lerp, sparks, state, type MobLook, type View } from '../view.ts';

const S = state(() => ({ /** куда тянется, сплющен (−) или вытянут (+) сейчас и тик назад; стоял ли */ to: 0, sq: 0, sqO: 0, ground: true }));
const size = (v: Pick<View, 'coat'>) => +v.coat || 1, FEET = new THREE.Matrix4().makeTranslation(0, -1.501, 0).multiply(new THREE.Matrix4().makeScale(1 / 16, 1 / 16, 1 / 16)), M = new THREE.Matrix4(), { random, sin, cos, PI } = Math;
const cube = (relax: number, splash: (x: number, y: number, z: number) => void, shrink: number): Omit<MobLook, 'layers'> => ({
  size, moves: v => { const s = S(v); return Math.abs(s.sq) > .002 || Math.abs(s.to) > .002; },
  tick: v => { // AbstractCubeMob.tick
    const s = S(v), n = size(v); s.sqO = s.sq; s.sq += (s.to - s.sq) * .5;
    if (v.ground && !s.ground) { s.to = -.5; for (let i = 0; i < n * 16; i++) { const a = random() * 2 * PI, d = (random() * .5 + .5) * .52 * n; splash(v.to.x + .5 + sin(a) * d, v.to.y + .5, v.to.z + .5 + cos(a) * d); } } else if (!v.ground && s.ground) s.to = 1;
    s.ground = v.ground; s.to *= relax;
  },
  pose: (v, { P, pt }) => { // applySizeAndSquish
    const s = S(v), n = size(v), sq = lerp(pt, s.sqO, s.sq), w = 1 / (sq / (n * .5 + 1) + 1); v.inner.matrix.makeScale(-1, -1, 1); if (shrink !== 1) v.inner.matrix.multiply(M.makeScale(shrink, shrink, shrink)).multiply(M.makeTranslation(0, .001, 0));
    v.inner.matrix.multiply(M.makeScale(w * n, n / w, w * n)).multiply(FEET); for (let i = 0; i < 8; i++) if (P['cube' + i]) P['cube' + i].position.y = -(4 - i) * Math.max(0, sq) * 1.7;
  },
});
export const slime: MobLook = { ...cube(.6, (x, y, z) => sparks.goo?.(x, y, z), .999), layers: () => [{ m: 'slime', t: 'slime/slime' }, { m: 'slime_outer', t: 'slime/slime', veil: true }] };
export const magma_cube: MobLook = { ...cube(.9, (x, y, z) => sparks.flame?.(x, y, z), 1), layers: () => [{ m: 'magma_cube', t: 'slime/magmacube' }] };
