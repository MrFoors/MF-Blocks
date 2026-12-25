// Молния (LightningBoltRenderer): ствол и две ветки по восемь кусков, четыре слоя друг в друге; гром слышно везде, небо на миг светлеет. Одна сетка на вспышку, рисуется 0,2 с
import * as THREE from 'three';
import { GameRandom } from '../core/random.ts';
import { sound } from '../client/sound.ts';
import { frameHooks, scene, wake } from './scene.ts';

const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(.45, .45, .5), opacity: .3, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
const live: { m: THREE.Mesh, end: number }[] = []; let flash = 0;
/** 1 — небо светится от молнии (setSkyFlashTime: два тика) */
export const flashing = () => performance.now() < flash;
function shape(seed: bigint) {
  const pos: number[] = [], xs: number[] = [], zs: number[] = [], r = new GameRandom(seed); let X = 0, Z = 0; for (let h = 7; h >= 0; h--) { xs[h] = X; zs[h] = Z; X += r.int(11) - 5; Z += r.int(11) - 5; }
  for (let layer = 0; layer < 4; layer++) { const q = new GameRandom(seed); // каждый слой — тот же рисунок, но толще
    for (let b = 0; b < 3; b++) { const from = 7 - b, to = b ? from - 2 : 0; let x = xs[from] - X, z = zs[from] - Z;
      for (let h = from; h >= to; h--) { const x1 = x, z1 = z, w = b ? 31 : 11; x += q.int(w) - (w >> 1); z += q.int(w) - (w >> 1); let a = .1 + layer * .2, c = a; if (!b) { a *= h * .1 + 1; c *= (h - 1) * .1 + 1; }
        for (const [p, s, u, v] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { const A = [x + p * c, h * 16, z + s * c], B = [x1 + p * a, (h + 1) * 16, z1 + s * a], C = [x1 + u * a, (h + 1) * 16, z1 + v * a], D = [x + u * c, h * 16, z + v * c]; pos.push(...A, ...B, ...C, ...A, ...C, ...D); } } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
}
/** от ядра: где (координаты игры), вид, первая ли вспышка */
export function strike(x: number, y: number, z: number, seed: string, first: boolean) {
  const now = performance.now(), m = new THREE.Mesh(shape(BigInt(seed)), mat); m.position.set(x - .5, y - .5, z - .5); m.renderOrder = 5; scene.add(m); live.push({ m, end: now + 200 }); flash = now + 100;
  if (first) { sound('entity.lightning_bolt.thunder', 1, .8 + Math.random() * .2); sound('entity.lightning_bolt.impact', 2, .5 + Math.random() * .2, [x, y, z]); } wake();
}
frameHooks.push(Object.assign(() => { if (!live.length) return false; const now = performance.now(); for (let i = live.length - 1; i >= 0; i--) if (now > live[i].end) { scene.remove(live[i].m); live[i].m.geometry.dispose(); live.splice(i, 1); } return true; }, { tag: 'молния' }));
