// Земля — общими буферами: участок 4×4 куска (256×256 блоков) × материал = одна сетка three.js и одна команда видеокарте (WEBGL_multi_draw) вместо команды на каждый кусок.
// Как у других: Sodium держит вершины участка (region) в одном буфере и рисует видимые секции одним glMultiDrawElementsBaseVertex. Только идея, код свой.
// Сетка куска (chunks.ts) — «деталь»: её вершины на процессоре, место в общем буфере — slot. Номера вершин пишет order() в cull.ts, что рисовать в этом кадре — compose() там же.
// Номер куска в участке — старшие 4 бита vp.w (mesh.ts, texarr.ts): сдвиг добавляет шейдер, поэтому матрица у участка одна
import * as THREE from 'three';
import { renderer, scene, veiled } from './scene.ts';

const S = 4, SIDE = 256; // кусков по стороне участка; блоков
const KIND: [name: string, items: number, size: number, type: 'UNSIGNED_SHORT' | 'UNSIGNED_BYTE' | 'BYTE'][] = [['vp', 4, 2, 'UNSIGNED_SHORT'], ['vt', 2, 2, 'UNSIGNED_SHORT'], ['vc', 4, 1, 'UNSIGNED_BYTE'], ['vn', 4, 1, 'BYTE']];
/** место детали: участок, первая грань, сколько граней */ export type Slot = { r: Region, q: number, n: number };
/** что рисовать: пары «сколько номеров, с какого байта» */ type Strips = { c: Int32Array, o: Int32Array, n: number, total: number };
const empty = (): Strips => ({ c: new Int32Array(64), o: new Int32Array(64), n: 0, total: 0 });

export class Region {
  mesh: THREE.Mesh; pieces = new Set<THREE.Mesh>(); draw = empty(); shade = empty(); /** угол участка в блоках */ x: number; z: number;
  private cap = 0; /** вершины (KIND) и последним — порядок граней */ private bufs: WebGLBuffer[] = []; private holes: [at: number, n: number][] = []; key: string;
  constructor(key: string, mat: THREE.Material, rx: number, rz: number, /** который буфер участка */ readonly nth: number) {
    this.key = key; this.x = rx * SIDE; this.z = rz * SIDE; const m = this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.geometry.boundingSphere = new THREE.Sphere(); m.position.set(this.x, 0, this.z); m.updateMatrixWorld(); m.userData.still = true; m.userData.land = true; m.frustumCulled = false; m.receiveShadow = true; m.visible = false;
    m.customDepthMaterial = mat.userData.depth; m.renderOrder = mat.alphaTest > 0 ? 1 : 0; m.onBeforeRender = () => { next = this.draw; }; m.onBeforeShadow = () => { next = this.shade; }; m.onAfterShadow = () => { next = null; }; scene.add(m);
  }
  /** влезет ли ещё n граней: вода одного участка — всегда вместе (её сортируют), остальное — не больше PAGE */ fits(n: number) { return !this.cap || this.cap + n <= PAGE || (this.mesh.material as THREE.Material).transparent || this.holes.some(h => h[1] >= n); }
  /** место под n граней: первая подходящая дыра, нет — буфер растёт в полтора раза (копирует сама видеокарта) */
  take(n: number) {
    for (;;) { const i = this.holes.findIndex(h => h[1] >= n); if (i >= 0) { const h = this.holes[i], at = h[0]; h[0] += n; h[1] -= n; if (!h[1]) this.holes.splice(i, 1); return at; }
      const old = this.cap, max = (this.mesh.material as THREE.Material).transparent ? Infinity : PAGE, last = this.holes[this.holes.length - 1], tail = last && last[0] + last[1] === old ? last[1] : 0; this.grow(Math.max(old + n - tail, Math.min(max, old ? Math.ceil(old * 1.5) : first(this)), 4096)); }
  }
  give(at: number, n: number) {
    const h = this.holes; let i = 0; while (i < h.length && h[i][0] < at) i++; h.splice(i, 0, [at, n]);
    if (i + 1 < h.length && at + n === h[i + 1][0]) { h[i][1] += h[i + 1][1]; h.splice(i + 1, 1); } if (i && h[i - 1][0] + h[i - 1][1] === at) { h[i - 1][1] += h[i][1]; h.splice(i, 1); }
  }
  /** места вершин (KIND, vp) */ get verts() { return this.bufs[0]; }
  /** сколько граней помещается */ get size() { return this.cap; }
  /** свой порядок граней — только у полупрозрачного: его сортируют. Остальным хватает общего (pattern) */ get own() { return (this.mesh.material as THREE.Material).transparent; }
  private grow(cap: number) {
    cap = roomy(2 ** Math.ceil(Math.log2(cap)), this.own); /* размеры — степени двойки: освободившийся набор подойдёт другому участку */ flush(); /* что ждёт отправки — ещё в прежние буферы */ sent.grow += this.cap * (this.own ? 104 : 80); const gl = renderer.getContext() as WebGL2RenderingContext, g = this.mesh.geometry, old = this.cap, was = this.bufs; this.cap = cap; if (old) this.give(old, cap - old); else this.holes = [[0, cap]];
    const now = this.bufs = claim(gl, cap, this.own); if (old) { now.forEach((_, i) => { const b = BYTES[i]; gl.bindBuffer(gl.COPY_READ_BUFFER, was[i]); gl.bindBuffer(gl.COPY_WRITE_BUFFER, now[i]); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, old * b); }); gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); if (was.length) yieldUp(gl, old, was); }
    // новые GLBufferAttribute, а не прежние с другим буфером: по ним three.js видит, что привязку надо собрать заново
    KIND.forEach(([name, items, size, type], i) => g.setAttribute(name, new THREE.GLBufferAttribute(now[i], gl[type], items, size as 1 | 2, cap * 4) as unknown as THREE.BufferAttribute)); g.setIndex(new THREE.GLBufferAttribute(this.own ? now[4] : pattern(gl, cap), gl.UNSIGNED_INT, 1, 4, cap * 6) as unknown as THREE.BufferAttribute);
  }
  fill(m: THREE.Mesh, q: number) { const l = m.userData.bits as Bits[]; sent.land += m.userData.part.n * 80; KIND.forEach(([, items, size], i) => { let at = q * 4 * items * size; for (const b of l) { send(this.bufs[i], false, at, b[i]); at += b[i].byteLength; } }); }
  /** номера вершин детали: с at-го */
  index(q: number, at: number, a: Uint32Array) { sent.order += a.byteLength; send(this.bufs[4], true, (q * 6 + at) * 4, a); }
  /** видеокарта забыла всё (телефон был в фоне): прежние буферы мертвы */
  lost() { const cap = this.cap; this.cap = 0; this.bufs = []; const holes = this.holes; this.grow(cap); this.holes = holes; for (const m of this.pieces) this.fill(m, (m.userData.slot as Slot).q); }
  end() { scene.remove(this.mesh); const g = this.mesh.geometry; for (const [name] of KIND) g.deleteAttribute(name); g.setIndex(null); g.dispose(); /* отцепили, иначе three.js удалит и сами буферы, а они ещё пригодятся */ const dead = new Set(this.bufs); for (const q of wait) q.list = q.list.filter(e => !dead.has(e.to)); if (this.cap) yieldUp(renderer.getContext() as WebGL2RenderingContext, this.cap, this.bufs); }
}
/** первая привязка решает, чем буферу быть, — номера вершин и сами вершины WebGL не смешивает. Привязка номеров живёт в VAO, а его ведёт three.js: свой не трогаем */
function make(gl: WebGL2RenderingContext, elem: boolean) {
  const b = gl.createBuffer()!; if (!elem) { gl.bindBuffer(gl.ARRAY_BUFFER, b); return b; }
  const vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); gl.bindVertexArray(vao); return b;
}
/** ОБЩИЙ ПОРЯДОК ГРАНЕЙ — один на всю землю и никогда не меняется: грань i — вершины 4i, 4i+3, 4i+2, 4i, 4i+2, 4i+1. Что видно, выбирают отрезки (cull.ts, runs), как у Sodium. Раньше у каждого участка был свой список, и каждый шаг и поворот
 *  переписывал его: до 162 МБ за минуту полёта, треть всего, что уходило видеокарте, кадрами по 1–2 МБ (замер 2026-12-29) */
let all: { buf: WebGLBuffer, cap: number } | null = null;
function pattern(gl: WebGL2RenderingContext, cap: number) {
  if (all && all.cap >= cap) return all.buf; cap = Math.max(cap, PAGE); const a = new Uint32Array(cap * 6); for (let i = 0, k = 0, v = 0; i < cap; i++, k += 6, v += 4) { a[k] = a[k + 3] = v; a[k + 1] = v + 3; a[k + 2] = a[k + 4] = v + 2; a[k + 5] = v + 1; }
  const buf = make(gl, true); gl.bindBuffer(gl.COPY_WRITE_BUFFER, buf); gl.bufferData(gl.COPY_WRITE_BUFFER, a, gl.STATIC_DRAW); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); all = { buf, cap }; return buf; // прежний, короче, ещё служит тем, кому хватает
}
/** байт на грань в каждом буфере */ const BYTES = [...KIND.map(([, items, size]) => 4 * items * size), 24];
/** НАБОРЫ ПРО ЗАПАС. В пути участки всё время то заводятся, то уходят, и каждый раз видеокарта получала до 6,5 МБ новых буферов: браузер их ещё и забивает нулями. Ушедший участок оставляет свои следующему; держим не больше SPARE граней (91 МБ). Было 40: в полёте игра выбрасывала набор и тут же просила такой же — 16 раз в минуту по 6,5 МБ (замер 2026-12-29); пик памяти от большего запаса не вырос */
const spare: { cap: number, own: boolean, bufs: WebGLBuffer[] }[] = [], SPARE = 14 << 16;
/** в запасе есть набор побольше (до двух раз) — берём его: и новый не нужен, и расти реже */ const roomy = (cap: number, own: boolean) => { let b = Infinity; for (const s of spare) if (s.own === own && s.cap >= cap && s.cap <= cap * 2) b = Math.min(b, s.cap); return b < Infinity ? b : cap; };
function claim(gl: WebGL2RenderingContext, cap: number, own: boolean) {
  const i = spare.findIndex(s => s.own === own && s.cap === cap); if (i >= 0) return spare.splice(i, 1)[0].bufs; sent.fresh += cap * (own ? 104 : 80);
  return BYTES.slice(0, own ? 5 : 4).map((b, i) => { const o = make(gl, i === 4); gl.bindBuffer(gl.COPY_WRITE_BUFFER, o); gl.bufferData(gl.COPY_WRITE_BUFFER, cap * b, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); return o; });
}
function yieldUp(gl: WebGL2RenderingContext, cap: number, bufs: WebGLBuffer[]) { spare.push({ cap, own: bufs.length > 4, bufs }); let n = 0; for (const s of spare) n += s.cap; while (n > SPARE) { const s = spare.shift()!; n -= s.cap; for (const b of s.bufs) gl.deleteBuffer(b); } }
let stage: [WebGLBuffer, WebGLBuffer] | null = null;
/** сколько байт ушло видеокарте: вершины, порядок граней, рост буферов, новые буферы — для замера */ export const sent = { land: 0, order: 0, grow: 0, fresh: 0 };
/** ОТПРАВКА — раз в кадр, одним куском: вершины и порядок граней копятся здесь, перед кадром уходят в промежуточный буфер, а из него видеокарта сама раскладывает по местам. Писать прямо в тот, из которого она ещё рисует прошлый кадр, — значит ждать её или копировать его целиком.
 *  Раньше так уходила каждая мелочь отдельно — на ходу 40–50 отправок за кадр. Первая — вершины, вторая — порядок: такие буферы WebGL не смешивает */
type Copy = { to: WebGLBuffer, at: number, from: number, n: number };
const wait = [0, 1].map(() => ({ data: new Uint8Array(1 << 18), n: 0, list: [] as Copy[] })), MOST = 4 << 20;
function send(to: WebGLBuffer, elem: boolean, at: number, a: Bits[number] | Uint32Array) {
  const n = a.byteLength; if (!n) return; let q = wait[+elem]; if (q.n && q.n + n > MOST) flush(); if (q.n + n > q.data.length) { const d = new Uint8Array(Math.max(q.n + n, q.data.length * 2)); d.set(q.data.subarray(0, q.n)); q.data = d; }
  q.data.set(new Uint8Array(a.buffer, a.byteOffset, n), q.n); const l = q.list[q.list.length - 1]; if (l && l.to === to && l.at + l.n === at && l.from + l.n === q.n) l.n += n; else q.list.push({ to, at, from: q.n, n }); q.n += n;
}
export function flush() {
  for (const elem of [0, 1]) { const q = wait[elem]; if (!q.n) continue; const gl = renderer.getContext() as WebGL2RenderingContext; stage ??= [make(gl, false), make(gl, true)];
    if (q.list.length) { gl.bindBuffer(gl.COPY_READ_BUFFER, stage[elem]); gl.bufferData(gl.COPY_READ_BUFFER, q.data.subarray(0, q.n), gl.STREAM_DRAW);
      for (const c of q.list) { gl.bindBuffer(gl.COPY_WRITE_BUFFER, c.to); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, c.from, c.at, c.n); }
      gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); }
    q.n = 0; q.list = []; }
}
/** на этот кадр хватит: остальное, что может подождать, — в следующих. Большие порции видеокарта телефона переваривает рывком. Кадры и так редкие (меньше 20 в секунду) — порция больше, до четырёх раз: иначе на слабом компьютере земля появлялась бы минутами */
const LOT = 384 << 10; let calm = 33, sentAt = 0; export const laden = () => !veiled.on && wait[0].n + wait[1].n > LOT * Math.max(1, Math.min(4, calm / 50));
/** в этом кадре почти ничего не уходит: можно отправить что-нибудь заранее */ export const idle = () => wait[0].n + wait[1].n < 65536;
/** перед кадром: отправить, что накопилось */ export function ship() { const t = performance.now(); calm += (Math.min(500, t - sentAt) - calm) * .05; sentAt = t; flush(); }

/** БУФЕР УЧАСТКА — не больше PAGE граней (6,5 МБ): полон — рядом заводится второй, это ещё одна команда. Раньше он рос без предела, и каждый раз видеокарта копировала его целиком: в лесу до 70 МБ в одном кадре (замер 2026-12-27) — рывок на ровном месте */
const PAGE = 1 << 16;
/** первый размер: второй и дальше — сразу полный; первый — половина самого большого с тем же материалом, чтобы не расти с малого */
const first = (r: Region) => { if (r.nth) return PAGE; let n = 0; for (const o of regions.values()) if (o.mesh.material === r.mesh.material) n = Math.max(n, o.size); return Math.min(PAGE, n >> 1); };
export const regions = new Map<string, Region>();
/** вершины клетки, как их прислал поток: место и слой, точка картинки, тон, нормаль (KIND). Деталь — список таких клеток подряд */ export type Bits = [Uint16Array, Uint16Array, Uint8Array, Int8Array];
/** положить деталь куска x, z в общий буфер */
export function lay(m: THREE.Mesh, x: number, z: number) {
  hook(); const mat = m.material as THREE.Material, rx = Math.floor(x / S), rz = Math.floor(z / S), n = m.userData.part.n; let r: Region | undefined;
  for (let i = 0; ; i++) { const key = mat.uuid + rx + ',' + rz + '#' + i; r = regions.get(key); if (!r) regions.set(key, r = new Region(key, mat, rx, rz, i)); if (r.fits(n)) break; }
  const q = r.take(n); m.userData.slot = { r, q, n } as Slot; r.pieces.add(m); r.fill(m, q);
}
/** СВЕРКА С ВИДЕОКАРТОЙ (audit.ts): у каждой детали — первая и последняя вершины. Копируем их в маленький буфер и читаем, когда она до него дойдёт, — кадр не ждёт. Не те — отправить деталь заново; done — сколько таких */
export function verify(l: THREE.Mesh[], done: (bad: number) => void) {
  l = l.filter(m => m.userData.slot && m.userData.bits.length); if (!l.length) return done(0); const gl = renderer.getContext() as WebGL2RenderingContext, own = gl.createBuffer()!, at = l.map(m => m.userData.slot as Slot); flush(); gl.bindBuffer(gl.COPY_WRITE_BUFFER, own); gl.bufferData(gl.COPY_WRITE_BUFFER, l.length * 16, gl.STREAM_READ);
  at.forEach((s, i) => { gl.bindBuffer(gl.COPY_READ_BUFFER, s.r.verts); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, s.q * 32, i * 16, 8); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, (s.q + s.n) * 32 - 8, i * 16 + 8, 8); }); gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); let n = 0;
  const look = () => { if (gl.isContextLost()) return; if (mark && gl.getSyncParameter(mark, gl.SYNC_STATUS) !== gl.SIGNALED && ++n < 40) return void setTimeout(look, 50); if (mark) gl.deleteSync(mark); const a = new Uint16Array(l.length * 8); gl.bindBuffer(gl.COPY_READ_BUFFER, own); gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, a); gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.deleteBuffer(own); let bad = 0;
    l.forEach((m, i) => { const b = m.userData.bits as Bits[], f = b[0][0], e = b[b.length - 1][0]; if (m.userData.slot !== at[i]) return; for (let k = 0; k < 4; k++) if (a[i * 8 + k] !== f[k] || a[i * 8 + 4 + k] !== e[e.length - 4 + k]) { at[i].r.fill(m, at[i].q); bad++; return; } }); done(bad); }; setTimeout(look, 50);
}
export function lift(m: THREE.Mesh) { const s = m.userData.slot as Slot; if (!s) return; m.userData.slot = null; s.r.give(s.q, s.n); s.r.pieces.delete(m); if (!s.r.pieces.size) { regions.delete(s.r.key); s.r.end(); } }
export function strip(s: Strips, count: number, first: number) { // first — номер в списке номеров вершин участка
  if (!count) return; const at = first * 4, i = s.n - 1; s.total += count; if (i >= 0 && s.o[i] + s.c[i] * 4 === at) { s.c[i] += count; return; }
  if (s.n === s.c.length) { const c = new Int32Array(s.n * 2), o = new Int32Array(s.n * 2); c.set(s.c); o.set(s.o); s.c = c; s.o = o; } s.c[s.n] = count; s.o[s.n++] = at;
}

/** много отрезков разом; total — сколько в них номеров вершин */
export function strips(s: Strips, c: Int32Array, o: Int32Array, total: number) {
  const i = s.n - 1; if (i >= 0 && c.length && s.o[i] + s.c[i] * 4 === o[0]) { s.c[i] += c[0]; s.total += total; if (c.length === 1) return; c = c.subarray(1); o = o.subarray(1); total = 0; } // встык с прошлым — одним отрезком
  const n = s.n + c.length; if (n > s.c.length) { const k = Math.max(n, s.c.length * 2), a = new Int32Array(k), b = new Int32Array(k); a.set(s.c); b.set(s.o); s.c = a; s.o = b; } s.c.set(c, s.n); s.o.set(o, s.n); s.n = n; s.total += total;
}
let hooked = false, multi: any = null, next: Strips | null = null; /** картинку надо разложить заново: видеокарта всё забыла */ export const onLost: { f?: () => void } = {};
/** three.js умеет multi draw только в BatchedMesh со своим шейдером, поэтому подменяем саму команду. Расширения нет — те же полосы по одной */
function hook() {
  if (hooked) return; hooked = true; const gl = renderer.getContext() as WebGL2RenderingContext, draw = gl.drawElements; multi = gl.getExtension('WEBGL_multi_draw');
  gl.drawElements = function (mode: number, n: number, type: number, at: number) {
    const s = next; next = null; if (!s) return draw.call(gl, mode, n, type, at); if (!s.n) return; flush();
    if (multi) multi.multiDrawElementsWEBGL(mode, s.c, 0, type, s.o, 0, s.n); else for (let i = 0; i < s.n; i++) draw.call(gl, mode, s.c[i], type, s.o[i]);
  };
  renderer.domElement.addEventListener('webglcontextrestored', () => { for (const q of wait) { q.n = 0; q.list = []; } spare.length = 0; all = null; multi = gl.getExtension('WEBGL_multi_draw'); stage = null; for (const r of regions.values()) r.lost(); onLost.f?.(); });
}
