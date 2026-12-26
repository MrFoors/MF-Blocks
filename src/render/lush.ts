// Своя пышная листва (просил пользователь 2026-12-26): не из ресурспака и не из игры. На каждой наружной грани кроны — наклонная плоскость с рваным краем, шире блока:
// листья лежат внахлёст, как черепица, и торчат за край. Раньше две плоскости шли сквозь блок — вблизи их было видно с ребра, полосками (заметил пользователь 2026-12-26). Внутри кроны — ничего. Картинку делаем из той листвы, что стоит сейчас, поэтому подходит к любому дереву, биому и ресурспаку.
// Видны только вблизи и тают (thin.ts, LUSH). Наклон, поворот и сдвиг — от места блока: рядов нет, и после правки ничего не прыгает
import * as THREE from 'three';
import { SIDE, h32 } from './lushShape.ts';


/** картинка куста: листва, уложенная на 2 блока, с рваным круглым краем */
function bush(t: THREE.Texture) {
  const im = (t as any).image as { data: Uint8Array, width: number }, S = im.width, N = Math.round(S * SIDE), out = new Uint8Array(N * N * 4), step = Math.max(1, S / 16), W = 11, wave = (i: number) => (h32(i % W, 7, 3) & 255) / 255;
  let seen = 0; for (let i = 3; i < S * S * 4; i += 4) if (im.data[i] > 127) seen++; const dim = 1 - .48 * (1 - seen / (S * S)); // у самого блока прорези тёмные (texarr.ts, leafLayer) — куст закрывает их и вблизи делал крону светлее, чем вдали
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const X = (Math.floor(x / step) + .5) * step / N * 2 - 1, Y = (Math.floor(y / step) + .5) * step / N * 2 - 1, r = Math.hypot(X, Y), a = (Math.atan2(Y, X) / Math.PI + 1) / 2 * W, i = Math.floor(a), f = a - i;
    const edge = .62 + .32 * (wave(i) * (1 - f) + wave(i + 1) * f) + ((h32(Math.floor(x / step), 1, Math.floor(y / step)) & 255) / 255 - .5) * .22; // крупные выступы и отдельные листики
    const p = (y % S * S + x % S) * 4, q = (y * N + x) * 4; for (let k = 0; k < 3; k++) out[q + k] = im.data[p + k] * dim; out[q + 3] = r < edge && im.data[p + 3] > 127 ? 255 : 0;
  }
  const n = new THREE.DataTexture(out, N, N); n.userData = { alpha: t.userData.alpha === 1 ? 1 : 0 }; return n;
}
const mats = new WeakMap<THREE.Material, THREE.MeshLambertMaterial>();
/** материал куста для материала листвы (тон и окраска по биому — его же) */
export function lushMat(m: any) {
  let q = mats.get(m); if (!q) { mats.set(m, q = m.clone() as THREE.MeshLambertMaterial); q.userData = { ...m.userData, lush: true }; q.map = bush(m.map); q.alphaTest = .5; q.transparent = false; q.side = THREE.FrontSide; /* изнанку закрывает крона, а стоила она десятую часть кадра (замер на телефоне 2026-12-26); ребром листики и так тают (texarr.ts), поэтому не выскакивают */ } return q;
}
