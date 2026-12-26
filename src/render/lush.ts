// Своя пышная листва (просил пользователь 2026-12-26): не из ресурспака и не из игры. На каждой наружной грани кроны — наклонная плоскость с рваным краем, шире блока:
// листья лежат внахлёст, как черепица, и торчат за край. Раньше две плоскости шли сквозь блок — вблизи их было видно с ребра, полосками (заметил пользователь 2026-12-26). Внутри кроны — ничего. Картинку делаем из той листвы, что стоит сейчас, поэтому подходит к любому дереву, биому и ресурспаку.
// Видны только вблизи и тают (thin.ts, LUSH). Наклон, поворот и сдвиг — от места блока: рядов нет, и после правки ничего не прыгает
import * as THREE from 'three';

const SIDE = 2; // плоскость в блоках: точки картинки — того же размера, что у самой листвы
const h32 = (x: number, y: number, z: number) => { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = Math.imul(h ^ h >>> 13, 1274126177); return (h ^ h >>> 16) >>> 0; };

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
  let q = mats.get(m); if (!q) { mats.set(m, q = m.clone() as THREE.MeshLambertMaterial); q.userData = { ...m.userData, lush: true }; q.map = bush(m.map); q.alphaTest = .5; q.transparent = false; q.side = THREE.DoubleSide; } return q;
}
const quad = { mat: null as any, p: new Array<number>(12), u: [0, 1, 0, 0, 1, 0, 1, 1], n: [0, 1, 0], d: 0 };
/** плоскости на открытых гранях блока x, y, z: open — какие открыты (1 << 0…5: +x −x +y −y +z −z); put получает каждую (одна и та же запись — сразу разложить) */
export function lush(mat: THREE.Material, x: number, y: number, z: number, open: number, put: (q: typeof quad) => void) {
  const r = SIDE / 2; quad.mat = mat;
  for (let d = 0; d < 6; d++) { if (!(open >> d & 1)) continue;
    const h = h32(x * 7 + d, y, z), b = (i: number) => (h >>> i * 4 & 15) / 15, k = d >> 1, s = d & 1 ? -1 : 1, i = (k + 1) % 3, j = (k + 2) % 3;
    // e — вдоль плоскости, f — поперёк: повёрнуты вокруг грани и наклонены, один край уходит в блок, другой торчит наружу
    const w = b(0) * Math.PI * 2, tu = (b(1) - .5) * .9, tv = (b(2) - .5) * .9, e = [0, 0, 0], f = [0, 0, 0], c = Math.cos(w), n = Math.sin(w), at = (.54 + .16 * b(3)) * s;
    e[i] = c * Math.cos(tu); e[j] = n * Math.cos(tu); e[k] = Math.sin(tu); f[i] = -n * Math.cos(tv); f[j] = c * Math.cos(tv); f[k] = Math.sin(tv);
    for (let v = 0; v < 4; v++) { const p = v < 2 ? -r : r, q = v === 0 || v === 3 ? r : -r; for (let a = 0; a < 3; a++) quad.p[v * 3 + a] = e[a] * p + f[a] * q + (a === k ? at : 0); }
    quad.d = d; quad.n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; /* нормаль — самой плоскости: по ней видно, что она ребром; свет берём по грани d (texarr.ts) */ // светлота — как у самой грани блока: иначе вблизи крона светлее, чем вдали (заметил пользователь 2026-12-26)
    put(quad);
  }
}
