// Своя пышная листва (просил пользователь 2026-12-26): не из ресурспака и не из игры. На каждом наружном блоке кроны — две наклонные плоскости с рваным краем,
// внутри кроны — ничего. Картинку делаем из той листвы, что стоит сейчас, поэтому подходит к любому дереву, биому и ресурспаку.
// Видны только вблизи и тают (thin.ts, TWIG). Наклон, поворот и сдвиг — от места блока: рядов нет, и после правки ничего не прыгает
import * as THREE from 'three';

const SIDE = 1.5; // плоскость в блоках: точки картинки — того же размера, что у самой листвы
const h32 = (x: number, y: number, z: number) => { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = Math.imul(h ^ h >>> 13, 1274126177); return (h ^ h >>> 16) >>> 0; };

/** картинка куста: листва, уложенная на 1,5 блока, с рваным круглым краем */
function bush(t: THREE.Texture) {
  const im = (t as any).image as { data: Uint8Array, width: number }, S = im.width, N = Math.round(S * SIDE), out = new Uint8Array(N * N * 4), step = Math.max(1, S / 16), W = 11, wave = (i: number) => (h32(i % W, 7, 3) & 255) / 255;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const X = (Math.floor(x / step) + .5) * step / N * 2 - 1, Y = (Math.floor(y / step) + .5) * step / N * 2 - 1, r = Math.hypot(X, Y), a = (Math.atan2(Y, X) / Math.PI + 1) / 2 * W, i = Math.floor(a), f = a - i;
    const edge = .66 + .3 * (wave(i) * (1 - f) + wave(i + 1) * f) + ((h32(Math.floor(x / step), 1, Math.floor(y / step)) & 255) / 255 - .5) * .22; // крупные выступы и отдельные листики
    const p = (y % S * S + x % S) * 4, q = (y * N + x) * 4; for (let k = 0; k < 3; k++) out[q + k] = im.data[p + k]; out[q + 3] = r < edge && im.data[p + 3] > 127 ? 255 : 0;
  }
  const n = new THREE.DataTexture(out, N, N); n.userData = { alpha: t.userData.alpha === 1 ? 1 : 0 }; return n;
}
const mats = new WeakMap<THREE.Material, THREE.MeshLambertMaterial>();
/** материал куста для материала листвы (тон и окраска по биому — его же) */
export function lushMat(m: any) {
  let q = mats.get(m); if (!q) { mats.set(m, q = m.clone() as THREE.MeshLambertMaterial); q.userData = { ...m.userData, lush: true }; q.map = bush(m.map); q.alphaTest = .5; q.transparent = false; q.side = THREE.DoubleSide; } return q;
}
const quad = { mat: null as any, p: new Array<number>(12), u: [0, 1, 0, 0, 1, 0, 1, 1], n: [0, 1, 0] };
/** две плоскости куста на блоке x, y, z; put получает каждую (одна и та же запись — сразу разложить) */
export function lush(mat: THREE.Material, x: number, y: number, z: number, put: (q: typeof quad) => void) {
  const h = h32(x, y, z), b = (i: number) => (h >>> i * 4 & 15) / 15, yaw = b(0) * Math.PI / 2, r = SIDE / 2; quad.mat = mat;
  for (let k = 0; k < 2; k++) {
    // a — вдоль плоскости по горизонтали, c — вверх с наклоном: круче 45° или положе — у каждого блока своё
    const w = yaw + k * Math.PI / 2, t = (.35 + .5 * b(1 + k)) * (h >>> 28 + k & 1 ? 1 : -1), ax = Math.cos(w), az = Math.sin(w), cx = -az * Math.sin(t), cy = Math.cos(t), cz = ax * Math.sin(t), ox = (b(3) - .5) * .3, oy = (b(4) - .5) * .3, oz = (b(5) - .5) * .3, f = h >>> 30 + k & 1 ? -r : r;
    for (let v = 0; v < 4; v++) { const s = v < 2 ? -f : f, u = v === 0 || v === 3 ? r : -r; quad.p[v * 3] = ox + ax * s + cx * u; quad.p[v * 3 + 1] = oy + cy * u; quad.p[v * 3 + 2] = oz + az * s + cz * u; }
    const nx = az * cy, nz = -ax * cy, l = Math.hypot(nx * .35, 1, nz * .35); quad.n = [nx * .35 / l, 1 / l, nz * .35 / l]; // свет — почти как у верха кроны: иначе половина плоскостей чёрная
    put(quad);
  }
}
