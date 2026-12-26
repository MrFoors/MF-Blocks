// Все мобы одного вида — одной командой видеокарте на материал, а не по команде на каждую ногу и голову. Как в игре (ModelFeatureRenderer: вершины моделей считает процессор,
// ключ пачки — RenderType). Сами детали остаются на месте: виды по-прежнему крутят части, меняют материал и прячут детали — здесь только собираем, что вышло.
// ponytail: полупрозрачное (слизь, отметины, ветер) и со своим шейдером — по-старому, отдельно: ему важен порядок
import * as THREE from 'three';
import { scene } from '../scene.ts';

/** слой камеры для деталей, что уже в общей сетке: их видит только окошко с мобом (player.ts, dollCam) */ export const PACKED = 1;
const MAX = 1200; // вершин: крупнее (предмет в руке из сотен точек) — своей командой
/** что менялось с прошлого кадра: от, до */ type Span = [number, number];
type Batch = { mesh: THREE.Mesh, p: Float32Array, n: Int8Array, u: Float32Array, i: Uint32Array, v: number, k: number, idle: number,
  /** Прошлый кадр по деталям, в том же порядке: форма, с какой вершины и номера легла, версии её точек и картинки, матрица (3×3, место, зеркало). Мобы идут одним порядком, поэтому картинка и номера вершин
   *  почти всегда те же, а у стоящих — и точки. Совпало — не считаем и не отправляем видеокарте */ geo: (THREE.BufferGeometry | null)[], from: Int32Array, mat: Float64Array, e: number, dp: Span, dn: Span, du: Span, di: Span };
const span = (): Span => [Infinity, 0], mark = (s: Span, a: number, b: number) => { if (a < s[0]) s[0] = a; if (b > s[1]) s[1] = b; };
const all = new Map<THREE.Material, Batch[]>(), at = new THREE.Vector3(), group = new THREE.Group(); group.name = 'мобы'; scene.add(group);
/** для замера и сверки: по-старому, каждая деталь отдельно */ export const apart = { on: false };

const kin = new WeakMap<THREE.Material, boolean>();
function fits(m: any) { // материал не меняет класс на ходу, поэтому ответ помним
  let r = kin.get(m); if (r === undefined) kin.set(m, r = !m.vertexColors && !m.stencilWrite && !Object.hasOwn(m, 'onBeforeCompile') && (m.isMeshLambertMaterial && !m.transparent || m.isMeshBasicMaterial && m.transparent && !m.depthWrite && m.blending === THREE.AdditiveBlending)); return r;
}
const shapes = new WeakMap<THREE.BufferGeometry, boolean>();
function plain(g: THREE.BufferGeometry) { let r = shapes.get(g); if (r === undefined) { const a = g.attributes; shapes.set(g, r = !!(g.index && a.position && a.normal && a.uv) && a.position.count <= MAX && Object.keys(a).length === 3 && !(a.position as any).isInterleavedBufferAttribute); } return r; }
const eligible = (m: any) => !apart.on && !m.isInstancedMesh && !m.castShadow && !m.receiveShadow && !Object.hasOwn(m, 'onBeforeRender') && !Array.isArray(m.material) && m.material.visible && fits(m.material) && plain(m.geometry);

function room(b: Batch, v: number, k: number) {
  if (v * 3 > b.p.length) { const n = Math.max(v, b.p.length / 3 * 2, 512), p = new Float32Array(n * 3), q = new Int8Array(n * 4), u = new Float32Array(n * 2); p.set(b.p); q.set(b.n); u.set(b.u); b.p = p; b.n = q; b.u = u; fresh(b); }
  if (k > b.i.length) { const i = new Uint32Array(Math.max(k, b.i.length * 2, 768)); i.set(b.i); b.i = i; fresh(b); }
}
/** массивы выросли — новые буферы */
function fresh(b: Batch) {
  b.mesh.geometry.dispose(); const g = b.mesh.geometry = new THREE.BufferGeometry(), set = (n: string, a: THREE.BufferAttribute) => { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); };
  set('position', new THREE.BufferAttribute(b.p, 3)); set('normal', new THREE.BufferAttribute(b.n, 4, true)); set('uv', new THREE.BufferAttribute(b.u, 2)); g.setIndex(new THREE.BufferAttribute(b.i, 1).setUsage(THREE.DynamicDrawUsage));
}
function batch(m: THREE.Material, order: number): Batch {
  let l = all.get(m); if (!l) all.set(m, l = []); for (const b of l) if (b.mesh.renderOrder === order) return b;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m), b: Batch = { mesh, p: new Float32Array(0), n: new Int8Array(0), u: new Float32Array(0), i: new Uint32Array(0), v: 0, k: 0, idle: 0, geo: [], from: new Int32Array(64), mat: new Float64Array(208), e: 0, dp: span(), dn: span(), du: span(), di: span() }; mesh.renderOrder = order; mesh.frustumCulled = false; group.add(mesh); l.push(b); return b;
}
function add(m: THREE.Mesh) {
  const g = m.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array, I = g.index!.array, n = g.attributes.position.count, k = I.length, b = batch(m.material as THREE.Material, m.renderOrder); room(b, b.v + n, b.k + k);
  const e = m.matrixWorld.elements, a = e[0], c = e[1], d = e[2], f = e[4], h = e[5], j = e[6], q = e[8], r = e[9], s = e[10], x = e[12] - at.x, y = e[13] - at.y, z = e[14] - at.z;
  const j0 = b.e++, W = b.mat, w0 = j0 * 13, f0 = j0 * 4; if (f0 + 4 > b.from.length) { const o = new Int32Array(b.from.length * 2), q = new Float64Array(W.length * 2); o.set(b.from); q.set(W); b.from = o; b.mat = q; return void (b.e--, add(m)); }
  const T = b.from, pv = (g.attributes.position as THREE.BufferAttribute).version, uv = (g.attributes.uv as THREE.BufferAttribute).version, same = b.geo[j0] === g && T[f0] === b.v && T[f0 + 1] === b.k, still = same && T[f0 + 2] === pv;
  const spun = !still || W[w0] !== a || W[w0 + 1] !== c || W[w0 + 2] !== d || W[w0 + 3] !== f || W[w0 + 4] !== h || W[w0 + 5] !== j || W[w0 + 6] !== q || W[w0 + 7] !== r || W[w0 + 8] !== s, moved = spun || W[w0 + 9] !== x || W[w0 + 10] !== y || W[w0 + 11] !== z;
  if (moved) { const p = b.p; W[w0 + 9] = x; W[w0 + 10] = y; W[w0 + 11] = z; mark(b.dp, b.v, b.v + n);
    for (let i = 0, o = b.v * 3, e = n * 3; i < e; i += 3, o += 3) { const X = P[i], Y = P[i + 1], Z = P[i + 2]; p[o] = a * X + f * Y + q * Z + x; p[o + 1] = c * X + h * Y + r * Z + y; p[o + 2] = d * X + j * Y + s * Z + z; } }
  // нормаль — матрицей дополнений: верна и при сжатии (слизень, крипер); зеркальная деталь — обход вершин наоборот, как у three.js. У грани четыре вершины с одной нормалью — считаем раз
  let flip = W[w0 + 12] === 1;
  if (spun) { const A = h * s - j * r, B = j * q - f * s, C = f * r - h * q, D = d * r - c * s, E = a * s - d * q, F = c * q - a * r, G = c * j - d * h, H = d * f - a * j, J = a * h - c * f, w = b.n; flip = a * A + c * B + d * C < 0; const sign = flip ? -127 : 127;
    W[w0] = a; W[w0 + 1] = c; W[w0 + 2] = d; W[w0 + 3] = f; W[w0 + 4] = h; W[w0 + 5] = j; W[w0 + 6] = q; W[w0 + 7] = r; W[w0 + 8] = s; mark(b.dn, b.v, b.v + n); let ox = NaN, oy = 0, oz = 0, R = 0, S = 0, V = 0;
    for (let i = 0, t = b.v * 4, e = n * 3; i < e; i += 3, t += 4) { const nx = N[i], ny = N[i + 1], nz = N[i + 2]; if (nx !== ox || ny !== oy || nz !== oz) { ox = nx; oy = ny; oz = nz; const u = A * nx + D * ny + G * nz, v = B * nx + E * ny + H * nz, l = C * nx + F * ny + J * nz, len = sign / (Math.sqrt(u * u + v * v + l * l) || 1); R = u * len; S = v * len; V = l * len; }
      w[t] = R; w[t + 1] = S; w[t + 2] = V; } }
  if (!same || T[f0 + 3] !== uv) { b.u.set(U as Float32Array, b.v * 2); mark(b.du, b.v, b.v + n); }
  if (!same || W[w0 + 12] !== (flip ? 1 : 0)) { const base = b.v, o = b.k, ix = b.i; W[w0 + 12] = flip ? 1 : 0; mark(b.di, o, o + k); if (flip) for (let i = 0; i < k; i += 3) { ix[o + i] = I[i] + base; ix[o + i + 1] = I[i + 2] + base; ix[o + i + 2] = I[i + 1] + base; } else for (let i = 0; i < k; i++) ix[o + i] = I[i] + base; }
  b.geo[j0] = g; T[f0] = b.v; T[f0 + 1] = b.k; T[f0 + 2] = pv; T[f0 + 3] = uv;
  b.v += n; b.k += k;
}
function walk(o: THREE.Object3D) {
  if (!o.visible) return; if ((o as any).isMesh) { const ok = eligible(o); o.layers.mask = ok ? 1 << PACKED : 1; if (ok) add(o as THREE.Mesh); } const c = o.children; for (let i = 0; i < c.length; i++) walk(c[i]);
}
/** видеокарте — только то, что изменилось. Кадр мог собраться, а нарисован не быть (кадры пропускаем) — неотправленное копится: диапазоны three.js стирает сам, когда отправит */
function send(a: THREE.BufferAttribute, s: Span, size: number) { if (s[1] <= s[0]) return; a.addUpdateRange(s[0] * size, (s[1] - s[0]) * size); if (a.updateRanges.length > 8) { let x = Infinity, y = 0; for (const r of a.updateRanges) { x = Math.min(x, r.start); y = Math.max(y, r.start + r.count); } a.clearUpdateRanges(); a.addUpdateRange(x, y - x); } a.needsUpdate = true; s[0] = Infinity; s[1] = 0; }
/** раз в кадр, когда известно, кого видно: собрать видимых мобов в общие сетки */
export function flock(cam: THREE.Vector3, mobs: Iterable<{ obj: THREE.Object3D }>) {
  at.set(Math.floor(cam.x), Math.floor(cam.y), Math.floor(cam.z)); group.position.copy(at); // от камеры: вдали от начала мира у float не хватает точности
  for (const l of all.values()) for (const b of l) b.v = b.k = b.e = 0;
  for (const { obj } of mobs) if (obj.visible) { obj.userData.still = true; obj.updateMatrixWorld(); walk(obj); } // still — сцена второй раз места не считает (scene.ts)
  for (const [m, l] of all) { for (let i = l.length - 1; i >= 0; i--) { const b = l[i], g = b.mesh.geometry; b.geo.length = b.e; /* ушедшие детали забываем: их место могли занять другие */ b.mesh.visible = b.k > 0; if (!b.k) { if (++b.idle > 600) { g.dispose(); group.remove(b.mesh); l.splice(i, 1); } continue; }
    b.idle = 0; g.setDrawRange(0, b.k); send(g.attributes.position as THREE.BufferAttribute, b.dp, 3); send(g.attributes.normal as THREE.BufferAttribute, b.dn, 4); send(g.attributes.uv as THREE.BufferAttribute, b.du, 2); send(g.index!, b.di, 1); } if (!l.length) all.delete(m); }
}
