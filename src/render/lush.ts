// Своя пышная листва (просил пользователь 2026-12-26; с 2026-12-31 — в духе BushyLeaves из Vanilla Tweaks, как в его сборке: «не с того ресурспака»): крона остаётся из блоков, а на каждой наружной грани —
// короткая рваная бахрома, две полоски крест-накрест (раскладка — lushShape.ts). Картинки свои: из той листвы, что стоит сейчас, поэтому подходят к любому дереву, биому и ресурспаку.
// Внутри кроны — ничего. Видна только вблизи и тает (thin.ts, LUSH). Какая полоска и как повёрнута — от места блока: рядов нет, и после правки ничего не прыгает
import * as THREE from 'three';
import { HANG, STRIPS, h32 } from './lushShape.ts';

/** восемь полосок бахромы 16×8 точек. Начало полоски (у самой грани) — строка 0. Глубже 7 точек не бывает: последняя строка пустая, следующая полоска не просвечивает на краю */
function fringe(t: THREE.Texture) {
  const im = (t as any).image as { data: Uint8Array, width: number }, S = im.width, N = S * 2, out = new Uint8Array(N * N * 4), step = Math.max(1, S / 16), on = (x: number, y: number) => im.data[((Math.floor((y + .5) * step) % S) * S + Math.floor((x + .5) * step) % S) * 4 + 3] > 127;
  for (let k = 0; k < STRIPS; k++) {
    const r = (i: number) => (h32(i, k, 11) & 1023) / 1024, deep = new Array<number>(16).fill(1), keep = new Uint8Array(128), y0 = k * 5 % 16; // y0 — с какой строки листвы брать точки: полоски разные
    for (let i = 0; i < 3; i++) { const at = (i + r(i)) * 16 / 3, tall = 2.6 + r(i + 4) * 3.2, wide = 2 + r(i + 8) * 1.8; for (let x = 0; x < 16; x++) deep[x] = Math.max(deep[x], tall * Math.sqrt(Math.max(0, 1 - ((x + .5 - at) / wide) ** 2)) + (r(x + 20) - .5) * 1.2); } // три пучка
    if (k >= HANG) for (let i = 0; i < 2; i++) { const x = Math.floor(2 + i * 7 + r(i + 40) * 5); deep[x] = 7 - i; deep[x + 1] = Math.max(deep[x + 1], 5 - i); } // пряди
    // только то, что держится за грань: точки по одной в воздухе не висят
    for (let y = 0; y < 7; y++) for (let x = 0; x < 16; x++) if (y < Math.min(7, Math.round(deep[x])) && (on(x, y + y0) || k >= HANG && y > 2) && (!y || keep[(y - 1) * 16 + x] || x && keep[(y - 1) * 16 + x - 1] || x < 15 && keep[(y - 1) * 16 + x + 1])) keep[y * 16 + x] = 1;
    for (let y = 0; y < S / 2; y++) for (let x = 0; x < S; x++) { let p = ((y + Math.round(y0 * step)) % S * S + x) * 4; const q = (((k >> 1) * S / 2 + y) * N + (k & 1) * S + x) * 4;
      if (im.data[p + 3] < 128) for (let i = 1; i < S; i++) { const o = ((y + Math.round(y0 * step)) % S * S + (x + i) % S) * 4; if (im.data[o + 3] > 127) { p = o; break; } } // прорезь листвы под прядью — цвет соседней точки
      for (let c = 0; c < 3; c++) out[q + c] = im.data[p + c]; out[q + 3] = keep[Math.floor(y / step) * 16 + Math.floor(x / step)] ? 255 : 0; }
  }
  const n = new THREE.DataTexture(out, N, N); n.userData = { alpha: t.userData.alpha === 1 ? 1 : 0 }; return n;
}
const mats = new WeakMap<THREE.Material, THREE.MeshLambertMaterial>();
/** материал куста для материала листвы (тон и окраска по биому — его же) */
export function lushMat(m: any) {
  let q = mats.get(m); if (!q) { mats.set(m, q = m.clone() as THREE.MeshLambertMaterial); q.userData = { ...m.userData, lush: true }; q.map = fringe(m.map); q.alphaTest = .5; q.transparent = false; q.side = THREE.DoubleSide; /* видна с обеих сторон — одной гранью, а не двумя */ } return q;
}
