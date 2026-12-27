// Земля — общими буферами: участок 4×4 куска (256×256 блоков) × материал = одна сетка three.js и одна команда видеокарте (WEBGL_multi_draw) вместо команды на каждый кусок.
// Как у других: Sodium держит вершины участка (region) в одном буфере и рисует видимые секции одним glMultiDrawElementsBaseVertex. Только идея, код свой.
// Сетка куска (chunks.ts) — «деталь»: её вершины на процессоре, место в общем буфере — slot. Номера вершин пишет order() в cull.ts, что рисовать в этом кадре — compose() там же.
// Номер куска в участке — старшие 4 бита vp.w (mesh.ts, texarr.ts): сдвиг добавляет шейдер, поэтому матрица у участка одна
import * as THREE from 'three';
import { renderer, scene } from './scene.ts';
import type { G } from './mesh.ts';

const S = 4, SIDE = 256; // кусков по стороне участка; блоков
const KIND: [name: string, items: number, size: number, type: 'UNSIGNED_SHORT' | 'UNSIGNED_BYTE' | 'BYTE'][] = [['vp', 4, 2, 'UNSIGNED_SHORT'], ['vt', 2, 2, 'UNSIGNED_SHORT'], ['vc', 4, 1, 'UNSIGNED_BYTE'], ['vn', 4, 1, 'BYTE']];
/** место детали: участок, первая грань, сколько граней */ export type Slot = { r: Region, q: number, n: number };
/** что рисовать: пары «сколько номеров, с какого байта» */ type Strips = { c: Int32Array, o: Int32Array, n: number, total: number };
const strips = (): Strips => ({ c: new Int32Array(64), o: new Int32Array(64), n: 0, total: 0 });

export class Region {
  mesh: THREE.Mesh; pieces = new Set<THREE.Mesh>(); draw = strips(); shade = strips(); /** угол участка в блоках */ x: number; z: number;
  private cap = 0; private bufs: WebGLBuffer[] = []; private ib: WebGLBuffer = null!; private holes: [at: number, n: number][] = []; key: string;
  constructor(key: string, mat: THREE.Material, rx: number, rz: number) {
    this.key = key; this.x = rx * SIDE; this.z = rz * SIDE; const m = this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.geometry.boundingSphere = new THREE.Sphere(); m.position.set(this.x, 0, this.z); m.updateMatrixWorld(); m.userData.still = true; m.userData.land = true; m.frustumCulled = false; m.receiveShadow = true; m.visible = false;
    m.customDepthMaterial = mat.userData.depth; m.renderOrder = mat.alphaTest > 0 ? 1 : 0; m.onBeforeRender = () => { next = this.draw; }; m.onBeforeShadow = () => { next = this.shade; }; m.onAfterShadow = () => { next = null; }; scene.add(m);
  }
  /** место под n граней: первая подходящая дыра, нет — буфер растёт в полтора раза (копирует сама видеокарта) */
  take(n: number) {
    for (;;) { const i = this.holes.findIndex(h => h[1] >= n); if (i >= 0) { const h = this.holes[i], at = h[0]; h[0] += n; h[1] -= n; if (!h[1]) this.holes.splice(i, 1); return at; }
      const old = this.cap, last = this.holes[this.holes.length - 1], tail = last && last[0] + last[1] === old ? last[1] : 0; this.grow(Math.max(old + n - tail, Math.ceil(old * 1.5), 4096)); }
  }
  give(at: number, n: number) {
    const h = this.holes; let i = 0; while (i < h.length && h[i][0] < at) i++; h.splice(i, 0, [at, n]);
    if (i + 1 < h.length && at + n === h[i + 1][0]) { h[i][1] += h[i + 1][1]; h.splice(i + 1, 1); } if (i && h[i - 1][0] + h[i - 1][1] === at) { h[i - 1][1] += h[i][1]; h.splice(i, 1); }
  }
  private grow(cap: number) {
    const gl = renderer.getContext() as WebGL2RenderingContext, g = this.mesh.geometry, old = this.cap; this.cap = cap; if (old) this.give(old, cap - old); else this.holes = [[0, cap]];
    const fresh = (bytes: number, elem: boolean, was?: WebGLBuffer, had = 0) => { const b = make(gl, elem); gl.bindBuffer(gl.COPY_WRITE_BUFFER, b); gl.bufferData(gl.COPY_WRITE_BUFFER, bytes, gl.DYNAMIC_DRAW); if (was) { gl.bindBuffer(gl.COPY_READ_BUFFER, was); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, had); gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.deleteBuffer(was); } gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); return b; };
    // новые GLBufferAttribute, а не прежние с другим буфером: по ним three.js видит, что привязку надо собрать заново
    KIND.forEach(([name, items, size, type], i) => { const b = this.bufs[i] = fresh(cap * 4 * items * size, false, this.bufs[i], old * 4 * items * size); g.setAttribute(name, new THREE.GLBufferAttribute(b, gl[type], items, size as 1 | 2, cap * 4) as unknown as THREE.BufferAttribute); });
    this.ib = fresh(cap * 24, true, this.ib ?? undefined, old * 24); g.setIndex(new THREE.GLBufferAttribute(this.ib, gl.UNSIGNED_INT, 1, 4, cap * 6) as unknown as THREE.BufferAttribute);
  }
  fill(m: THREE.Mesh, q: number) { const a = m.geometry.attributes; KIND.forEach(([name, items, size], i) => send(this.bufs[i], false, q * 4 * items * size, (a[name] as THREE.BufferAttribute).array as Uint16Array)); }
  /** клетки детали подряд с грани q: что на странице — отправить, что уже в видеокарте — скопировать там же (соседнее — одним разом) */
  mix(l: G[], q: number) {
    const gl = renderer.getContext() as WebGL2RenderingContext; let from = -1, to = 0, n = 0;
    const move = () => { if (n) KIND.forEach(([, items, size], i) => { const b = 4 * items * size; gl.bindBuffer(gl.COPY_READ_BUFFER, this.bufs[i]); gl.bindBuffer(gl.COPY_WRITE_BUFFER, this.bufs[i]); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, from * b, to * b, n * b); }); if (n) { gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); } n = 0; };
    for (const g of l) { const c = g.v / 4; if (g.at) { const s = (g.at.m.userData.slot as Slot).q + g.at.q; if (n && s === from + n) n += c; else { move(); from = s; to = q; n = c; } }
      else { move(); [g.p, g.u, g.c, g.n].forEach((a, i) => send(this.bufs[i], false, q * 4 * KIND[i][1] * KIND[i][2], a as Uint16Array)); } q += c; }
    move();
  }
  /** номера вершин детали: с at-го */
  index(q: number, at: number, a: Uint32Array) { send(this.ib, true, (q * 6 + at) * 4, a); }
  /** видеокарта забыла всё (телефон был в фоне): прежние буферы мертвы */
  lost() { const cap = this.cap; this.cap = 0; this.bufs = []; this.ib = null!; const holes = this.holes; this.grow(cap); this.holes = holes; for (const m of this.pieces) this.fill(m, (m.userData.slot as Slot).q); }
  end() { scene.remove(this.mesh); this.mesh.geometry.dispose(); const gl = renderer.getContext(); for (const b of [...this.bufs, this.ib]) gl.deleteBuffer(b); }
}
/** первая привязка решает, чем буферу быть, — номера вершин и сами вершины WebGL не смешивает. Привязка номеров живёт в VAO, а его ведёт three.js: свой не трогаем */
function make(gl: WebGL2RenderingContext, elem: boolean) {
  const b = gl.createBuffer()!; if (!elem) { gl.bindBuffer(gl.ARRAY_BUFFER, b); return b; }
  const vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); gl.bindVertexArray(vao); return b;
}
let stage: [WebGLBuffer, WebGLBuffer] | null = null;
/** через промежуточный буфер: писать прямо в тот, из которого видеокарта ещё рисует прошлый кадр, — значит ждать её или копировать его целиком */
function send(to: WebGLBuffer, elem: boolean, at: number, a: Uint16Array | Uint32Array) {
  if (!a.length) return; const gl = renderer.getContext() as WebGL2RenderingContext; stage ??= [make(gl, false), make(gl, true)];
  gl.bindBuffer(gl.COPY_READ_BUFFER, stage[+elem]); gl.bufferData(gl.COPY_READ_BUFFER, a, gl.STREAM_DRAW); gl.bindBuffer(gl.COPY_WRITE_BUFFER, to); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, at, a.byteLength); gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
}

export const regions = new Map<string, Region>();
/** положить деталь куска x, z в общий буфер */
export function lay(m: THREE.Mesh, x: number, z: number, /** из чего собрать, если часть клеток уже в видеокарте */ l?: G[]) {
  hook(); const mat = m.material as THREE.Material, rx = Math.floor(x / S), rz = Math.floor(z / S), key = mat.uuid + rx + ',' + rz; let r = regions.get(key); if (!r) regions.set(key, r = new Region(key, mat, rx, rz));
  const n = l ? l.reduce((a, g) => a + g.v / 4, 0) : m.geometry.getAttribute('vp').count / 4, q = r.take(n); m.userData.slot = { r, q, n } as Slot; r.pieces.add(m); if (l) r.mix(l, q); else r.fill(m, q);
}
export function lift(m: THREE.Mesh) { const s = m.userData.slot as Slot; if (!s) return; m.userData.slot = null; s.r.give(s.q, s.n); s.r.pieces.delete(m); if (!s.r.pieces.size) { regions.delete(s.r.key); s.r.end(); } }
export function strip(s: Strips, count: number, first: number) { // first — номер в списке номеров вершин участка
  if (!count) return; const at = first * 4, i = s.n - 1; s.total += count; if (i >= 0 && s.o[i] + s.c[i] * 4 === at) { s.c[i] += count; return; }
  if (s.n === s.c.length) { const c = new Int32Array(s.n * 2), o = new Int32Array(s.n * 2); c.set(s.c); o.set(s.o); s.c = c; s.o = o; } s.c[s.n] = count; s.o[s.n++] = at;
}

let hooked = false, multi: any = null, next: Strips | null = null; /** картинку надо разложить заново: видеокарта всё забыла */ export const onLost: { f?: () => void, /** вершин на странице нет — собрать землю заново; true — так и сделано */ redo?: () => boolean } = {};
/** three.js умеет multi draw только в BatchedMesh со своим шейдером, поэтому подменяем саму команду. Расширения нет — те же полосы по одной */
function hook() {
  if (hooked) return; hooked = true; const gl = renderer.getContext() as WebGL2RenderingContext, draw = gl.drawElements; multi = gl.getExtension('WEBGL_multi_draw');
  gl.drawElements = function (mode: number, n: number, type: number, at: number) {
    const s = next; next = null; if (!s) return draw.call(gl, mode, n, type, at); if (!s.n) return;
    if (multi) multi.multiDrawElementsWEBGL(mode, s.c, 0, type, s.o, 0, s.n); else for (let i = 0; i < s.n; i++) draw.call(gl, mode, s.c[i], type, s.o[i]);
  };
  renderer.domElement.addEventListener('webglcontextrestored', () => { multi = gl.getExtension('WEBGL_multi_draw'); stage = null; if (!onLost.redo?.()) for (const r of regions.values()) r.lost(); onLost.f?.(); });
}
