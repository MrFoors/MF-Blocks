// Сборка одной клетки куска (16×16 по горизонтали, SLAB по высоте) в грани: без three.js и страницы — работает и на странице (правка рукой должна быть видна сразу),
// и в потоке (render/meshPort.ts). Всё, что берётся снаружи, — в Env: номера соседей, таблицы палитры, модели, цвета биомов
import type { Tint } from '../core/world/biomes.ts';
import { corners, flowVec } from '../core/world/flow.ts';
import { CH, SLAB } from '../core/world/world.ts';
import { links } from '../core/world/sight.ts';
import { lush } from './lushShape.ts';
import { hardy } from './thin.ts';

/** материал массива текстур (на странице — сам материал, в потоке — его номер), слой, тон */
export type Info = { mat: any, layer: number, r: number, g: number, b: number, kind: Tint | null, two: boolean, /** полупрозрачное с одной стороны (лёд, цветное стекло): лежит в одной сетке с водой, изнанку прячет шейдер (texarr.ts) */ one?: boolean };
export type G = { p: Uint16Array, u: Uint16Array, c: Uint8Array, n: Int8Array, v: number, /** видны с двух сторон */ two: boolean, /** граней по сторонам (DIRV, последняя — в любую), после trim */ d?: Uint32Array }; // v — вершин записано; массивы растут вдвое
export const U1 = 2048, U0 = 8, fix = (v: number) => { const n = Math.round(v * U1); return n < 0 ? 0 : n > 65535 ? 65535 : n; };
/** заготовка растения (модель без объёма): грани в числах вершин, место — от угла клетки; по материалам */
export type Stamp = { weed: boolean, mats: (Info & { p: Uint16Array, u: Uint16Array, n: Int8Array })[] };
/** соединённые текстуры (CTM) — только на странице: правила — функции */
type Hook = { ctm(q: any, x: number, y: number, z: number, lift: boolean): void, ov(q: any, x: number, y: number, z: number, lift: boolean): void };
export type Tables = { /** модели по номеру палитры */ T: any[], /** сплошной */ O: Uint8Array, /** за ним ничего не видно: сплошной или листва полным кубом — её прорези закрашены (texarr.ts, leafLayer) */ Hd: Uint8Array, /** собирается гранями; 2 — тропинка и грядка: ниже блока, но бока между ними закрыты */ C: Uint8Array, /** листва */ Lv: Uint8Array, /** занимает сторону листвы: веток там нет */ By: Uint8Array, /** закрывает соседей в игре */ Oc: Uint8Array, /** жидкость в клетке */ Ft: Uint8Array, /** её количество */ Fa: Uint8Array, /** блок жидкости */ Lq: Uint8Array, /** твёрдый */ Sd: Uint8Array, /** стекло, листва: бок воды другой */ Ov: Uint8Array, /** первая листва с той же картинкой */ Lk: ArrayLike<number>, /** простая модель (ступенька, забор, бамбук): в общую сетку; 2 — и сверху такая же стоит вплотную */ Bk: Uint8Array };
export type Env = Tables & { idAt(x: number, y: number, z: number): number, min: number, /** срез по высоте */ cutY: number, /** листва: plain, own; со звёздочкой — прорези сквозные (gfx.ts, leafLook) */ leaves: string, /** цвет по биому: байты — в 3…5 */ rgb(kind: Tint, x: number, y: number, z: number): ArrayLike<number>, info(mat: any, leaf: boolean): Info, stamp(id: number): Stamp, lushOf(t: any): any, water: any, /** течение вниз (level 8…15) */ fall(id: number): boolean, /** рисуется иначе, чем стоит */ bare(x: number, y: number, z: number): number, /** есть ли такие вообще: тогда закрытые блоки смотрим по одному */ moving?(): boolean,
  ctm?: (o: { emit: (q: any, x: number, y: number, z: number, lift: boolean, ex: number, ez: number) => void, idAt: Env['idAt'], nb: number[], cid: () => number, off: (v: number) => void }) => Hook };
export type Layers = { x: number, z: number, layers: Map<number, Uint16Array> };
export type Slab = { groups: Map<any, G>, twigs: Map<any, G>[], /** трава, цветы, факелы, рельсы */ deco: Map<any, G>, inst: Map<number, number[]>, /** какие грани клетки видны друг из друга (sight.ts) */ see: number, /** глубоко под землёй, никому не видна: сквозь что видно — известно, а грани ещё не собраны (chunks.ts, deepOf) */ deep?: boolean };
/** только see — без граней: раз в двадцать дешевле */
export function seeOf(layers: Map<number, Uint16Array>, cell: number, Hd: Uint8Array) { const b = Math.floor(cell / 16), X = (cell & 3) * 16, Z = (cell >> 2 & 3) * 16; let n = 0; for (let h = 0, o = 0; h < SLAB; h++) { const l = layers.get(b * SLAB + h); for (let z = 0; z < 16; z++) for (let x = 0, i = (Z + z) * 64 + X; x < 16; x++, i++, o++) n += deaf[o] = l && Hd[l[i]] ? 1 : 0; } return links(deaf, n); }
const LO = (U0 - .5) * U1, HI = [LO + 16 * U1, LO + SLAB * U1, LO + 16 * U1], sideOf = new Uint16Array(65536);
const words = (a: { buffer: ArrayBufferLike }) => new Uint32Array(a.buffer);
/** ближние — раньше: из граней, что смотрят в одну сторону, та, что дальше в эту сторону, никогда не закрыта другими. Нарисовал её первой — точки за ней видеокарта уже не красит (замер 2026-12-29: в кроне джунглей каждая красилась дважды). По полблока, 64 полки на сторону; грани на одной полке — в прежнем порядке */
const shelf = new Uint32Array(7 * 64);
/** в каком порядке стороны лежат в клетке: верх, «в любую», восток, юг, запад, север, низ. Видно обычно верх и две соседние стороны — так они чаще одним отрезком (cull.ts, runs) */
export const LINE = [2, 6, 0, 4, 1, 5, 3];
/** грани клетки — подряд по сторонам, куда смотрят (cull.ts прячет повёрнутые от камеры); two — видны с обеих сторон. Сторона — по обходу вершин, как у видеокарты; грань вне клетки — «в любую» */
function bySide(g: G, two: boolean, deco = false) { // deco — вместо сторон по стойкости: самые стойкие — первыми
  const n = g.v / 4, d = g.d = new Uint32Array(deco ? 16 : 7), P = g.p, side = n > sideOf.length ? new Uint16Array(n) : sideOf; shelf.fill(0);
  for (let i = 0; i < n; i++) { let s = 6, w = 0;
    if (deco) s = 15 - (g.c[i * 16 + 3] >> 4); else if (!two) { const a = i * 16, c = a + 12, b = a + 8, x1 = P[c] - P[a], y1 = P[c + 1] - P[a + 1], z1 = P[c + 2] - P[a + 2], x2 = P[b] - P[a], y2 = P[b + 1] - P[a + 1], z2 = P[b + 2] - P[a + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2;
      const k = x && !y && !z ? 0 : y && !x && !z ? 1 : z && !x && !y ? 2 : -1; if (k >= 0) { const plus = (k ? k === 1 ? y : z : x) > 0, at = P[a + k]; if (P[a + 4 + k] === at && (plus ? at >= LO : at <= HI[k])) { s = k * 2 + (plus ? 0 : 1); w = plus ? 63 - (at >> 10) : at >> 10; } } }
    d[s]++; if (deco) side[i] = s; else shelf[side[i] = s * 64 + w]++; }
  const at = deco ? new Uint32Array(16) : shelf; if (deco) for (let s = 1; s < 16; s++) at[s] = at[s - 1] + d[s - 1]; else { let k = 0; for (const s of LINE) for (let i = s * 64, e = i + 64; i < e; i++) { const c = at[i]; at[i] = k; k += c; } }
  const p = new Uint16Array(n * 16), u = new Uint16Array(n * 8), c = new Uint8Array(n * 16), m = new Int8Array(n * 16);
  // переписываем по 4 байта: у грани место — 8 чисел, картинка, цвет и нормаль — по 4 (массивы — каждый в своей памяти, с её начала)
  const p1 = words(p), u1 = words(u), c1 = words(c), m1 = words(m), p0 = words(P), u0 = words(g.u), c0 = words(g.c), m0 = words(g.n);
  for (let i = 0; i < n; i++) { let o = at[side[i]]++ * 4, a = i * 4, O = o * 2, A = a * 2; for (let j = 0; j < 8; j++) p1[O++] = p0[A++]; for (let j = 0; j < 4; j++, o++, a++) { u1[o] = u0[a]; c1[o] = c0[a]; m1[o] = m0[a]; } }
  g.p = p; g.u = u; g.c = c; g.n = m;
}
// номера блоков слоя (z·64 + x) по клеткам 16×16: CELL[qz·4 + qx] — по строкам z, в строке по x (полосы граней идут по x)
const CELL = Array.from({ length: 16 }, (_, q) => { const a = new Uint16Array(256), x0 = (q & 3) * 16, z0 = (q >> 2) * 16; for (let j = 0; j < 256; j++) a[j] = (z0 + (j >> 4)) * 64 + x0 + (j & 15); return a; });
// грань блока закрыта его же формой целиком (ступенька сзади, плита снизу) — воду в нём с этой стороны не рисуем (isFaceOccludedBySelf)
export const DIRV = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; // как nb: восток, запад, верх, низ, юг, север
export function selfFaces(t: any): boolean[] {
  return t.selfF ||= DIRV.map(v => { const ax = v.findIndex(c => c !== 0), u = (ax + 1) % 3, w = (ax + 2) % 3, pos = v[ax] > 0;
    const f = (t.boxes || []).filter((b: number[]) => pos ? b[ax + 3] >= .4999 : b[ax] <= -.4999);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const p = -.5 + (i + .5) / 8, q = -.5 + (j + .5) / 8; if (!f.some((b: number[]) => b[u] <= p && p <= b[u + 3] && b[w] <= q && q <= b[w + 3])) return false; }
    return true; });
}
/** СТОПКА. Бок во всю высоту блока, у которого картинка по высоте — ровно одна плитка: у стебля бамбука, столба забора, цепи таких друг над другом до восьми в клетке, и вместо восьми граней хватает одной вытянутой — картинка повторится сама.
 *  В зарослях бамбук был третью всех треугольников кадра (замер 2026-12-29; заметил пользователь: смотришь на бамбук — FPS падает) */
function stacks(q: any): boolean {
  if (q.ctm || q.ov || q.di >= 0) return false; const { p, u } = q, up = [0, 1, 2, 3].filter(i => Math.abs(p[i * 3 + 1] - .5) < 1e-4), dn = [0, 1, 2, 3].filter(i => Math.abs(p[i * 3 + 1] + .5) < 1e-4); if (up.length !== 2 || dn.length !== 2) return false;
  return up.every(i => { const j = dn.find(j => Math.abs(p[i * 3] - p[j * 3]) < 1e-4 && Math.abs(p[i * 3 + 2] - p[j * 3 + 2]) < 1e-4); return j !== undefined && Math.abs(u[i * 2] - u[j * 2]) < 1e-4 && Math.abs(Math.abs(u[i * 2 + 1] - u[j * 2 + 1]) - 1) < 1e-4; });
}
/** бок, вытянутый на n блоков вверх */
function stretch(q: any, n: number) { const l: any[] = q.long ??= []; return l[n] ??= { ...q, long: undefined, p: q.p.map((v: number, i: number) => i % 3 === 1 && v > 0 ? v + n - 1 : v), u: q.u.map((v: number, i: number) => { if (!(i & 1)) return v; const k = i >> 1; if (q.p[k * 3 + 1] < 0) return v; const j = [0, 1, 2, 3].find(j => q.p[j * 3 + 1] < 0 && Math.abs(q.p[j * 3] - q.p[k * 3]) < 1e-4 && Math.abs(q.p[j * 3 + 2] - q.p[k * 3 + 2]) < 1e-4)!; return q.u[j * 2 + 1] + (v - q.u[j * 2 + 1]) * n; }) }; }
const deaf = new Uint8Array(256 * SLAB);
/** строки клетки по 16 блоков битами, слоями от нижнего соседа до верхнего: что-то стоит, глухой, глухой, но пропускать нельзя (рисуется не гранями) */
const SOME = new Uint16Array((SLAB + 2) * 16), DEAF = new Uint16Array((SLAB + 2) * 16), KEEP = new Uint16Array((SLAB + 2) * 16);
/** сборщик клеток; null — в клетке есть то, что умеет только страница */
export function mesher(env: Env): (c: Layers, cell: number) => Slab | null {
  const { idAt, T, O, C, Lv, Oc, Ft, Fa, Lq, Sd, Ov, By, Lk, Bk } = env, /** сквозь листву видно (LeavesBlock.cutoutLeaves) */ cut = env.leaves.endsWith('*'), look = env.leaves.replace('*', ''), Hd = cut ? O : env.Hd; let leaf = false, cid = 0;
  // группа — материал массива текстур (класс прозрачности); у вершины — слой текстуры и тон
  /** черновики граней — одни на все клетки: в готовое (bySide) они переписываются, а по 64 КБ новой памяти на каждую картинку клетки стоили четверть времени */
  const spare: Pick<G, 'p' | 'u' | 'c' | 'n'>[] = [], rough = (two: boolean): G => { const a = spare.pop(); return a ? { p: a.p, u: a.u, c: a.c, n: a.n, v: 0, two } : { p: new Uint16Array(4096), u: new Uint16Array(2048), c: new Uint8Array(4096), n: new Int8Array(4096), v: 0, two }; };
  const grow = (g: G) => { const n = g.p.length >> 1, p = new Uint16Array(n * 4), u = new Uint16Array(n * 2), c = new Uint8Array(n * 4), m = new Int8Array(n * 4); p.set(g.p); u.set(g.u); c.set(g.c); m.set(g.n); g.p = p; g.u = u; g.c = c; g.n = m; }, nb = [0, 0, 0, 0, 0, 0];
  let groups = new Map<any, G>(), inst = new Map<number, number[]>(), twigs = [0, 1, 2, 3].map(() => new Map<any, G>()), runs = new Map<number, any>();
  // веточки листвы — отдельными сетками по четвертям куска (32×32): «Пышная листва: рядом» показывает только ближние
  let decos = new Map<any, G>();
  const plant = (t: Stamp, x: number, y: number, z: number) => { // растение из заготовки: только прибавить место
    const dx = (x - X0) * U1, dy = (y - Y0) * U1, dz = (z - Z0) * U1, cw = cq0 | (t.weed ? hardy(x, z) : 15) << 4;
    for (const f of t.mats) { const k = f.p.length >> 2, bc = f.kind && env.rgb(f.kind, x, y, z), R = bc ? bc[3] : f.r, Gr = bc ? bc[4] : f.g, B = bc ? bc[5] : f.b;
      let g = decos.get(f.mat); if (!g) decos.set(f.mat, g = rough(f.two)); while ((g.v + k) * 4 > g.p.length) grow(g);
      g.u.set(f.u, g.v * 2); g.n.set(f.n, g.v * 4);
      for (let i = 0, j = g.v * 4, e = k * 4; i < e; i += 4, j += 4) { g.p[j] = f.p[i] + dx; g.p[j + 1] = f.p[i + 1] + dy; g.p[j + 2] = f.p[i + 2] + dz; g.p[j + 3] = f.p[i + 3] | tile; g.c[j] = R; g.c[j + 1] = Gr; g.c[j + 2] = B; g.c[j + 3] = cw; g.n[j + 3] = cy; }
      g.v += k; }
  };
  /** грань воды вплотную ко льду или стеклу — 32: её место среди полупрозрачного решает сторона, а не удалённость (chunks.ts, sortMesh) */ let under = 0;
  /** номер куска в участке 4×4 — над номером слоя: общий буфер участка один, сдвиг добавит шейдер (ground.ts) */ let tile = 0;
  let into = groups, off = 0, X0 = 0, Y0 = 0, Z0 = 0, cq0 = 0, cy = 0; const uv = new Float64Array(8); // X0… — угол клетки; // off — сдвиг веточки вдоль нормали: одинаковые плоскости соседних блоков не совпадают (не мерцают)
  const emit = (q: any, x: number, y: number, z: number, lift: boolean, ex: number, ez: number, ey = 1) => { // грань или прямоугольник ex×ez (у боков — ещё и ey вверх) одинаковых граней
    const f = env.info(q.mat, leaf);
    let g = into.get(f.mat); if (!g) into.set(f.mat, g = rough(f.two));
    if ((g.v + 4) * 4 > g.p.length) grow(g);
    const nx = Math.round(q.n[0] * 127), ny = Math.round(q.n[1] * 127), nz = Math.round(q.n[2] * 127);
    for (let v = 0, j = g.v * 4, w = 0; v < 4; v++, j += 4, w += 2) {
      const px = q.p[v * 3], py = q.p[v * 3 + 1], pz = q.p[v * 3 + 2], dx = ex > 1 && px > 0 ? ex - 1 : 0, dz = ez > 1 && pz > 0 ? ez - 1 : 0, dy = ey > 1 && py > 0 ? ey - 1 : 0;
      if (f.kind) { const bc = env.rgb(f.kind, x + dx, y, z + dz); g.c[j] = bc[3]; g.c[j + 1] = bc[4]; g.c[j + 2] = bc[5]; } // по биому: полоса граней — цвет своего края
      else { g.c[j] = f.r; g.c[j + 1] = f.g; g.c[j + 2] = f.b; }
      const wx = px + x + dx + q.n[0] * off, wy = (lift && py > .3 ? .5 : py) + y + dy + q.n[1] * off, wz = pz + z + dz + q.n[2] * off;
      g.p[j] = fix(wx - X0 + U0); g.p[j + 1] = fix(wy - Y0 + U0); g.p[j + 2] = fix(wz - Z0 + U0); g.p[j + 3] = f.layer | tile; g.c[j + 3] = cq0 | (f.one ? 16 : 0) | under; g.n[j] = nx; g.n[j + 1] = ny; g.n[j + 2] = nz; g.n[j + 3] = cy;
      if (q.big) { // CTM repeat одной картинкой: кусок — по месту в мире (как pick() в ctm.ts: верх картинки — север / сверху)
        const n = q.big, d = q.d;
        uv[w] = (d === 'north' ? .5 - wx : d === 'west' ? wz + .5 : d === 'east' ? .5 - wz : wx + .5) / n;
        uv[w + 1] = d === 'up' ? -(wz + .5) / n : d === 'down' ? (wz + .5) / n : (wy + .5) / n;
      } else { uv[w] = q.u[v * 2] + (dx && q.gx[0] * dx) + (dz && q.gz[0] * dz) + (dy && q.gy[0] * dy); uv[w + 1] = q.u[v * 2 + 1] + (dx && q.gx[1] * dx) + (dz && q.gz[1] * dz) + (dy && q.gy[1] * dy); }
    }
    const u0 = Math.floor(Math.min(uv[0], uv[2], uv[4], uv[6]) + 1e-6), v0 = Math.floor(Math.min(uv[1], uv[3], uv[5], uv[7]) + 1e-6);
    for (let w = 0, o = g.v * 2; w < 8; w += 2) { g.u[o + w] = fix(uv[w] - u0); g.u[o + w + 1] = fix(uv[w + 1] - v0); }
    g.v += 4;
  };
  const hook = env.ctm?.({ emit, idAt, nb, cid: () => cid, off: v => { off = v; } });
  /** лёд, цветное стекло — кубы с полупрозрачной картинкой */ const pane = (o: number) => { const t = T[o]; return !!t && (t.pane ??= !!t.quads?.[0]?.mat && !!env.info(t.quads[0].mat, false).one); };
  // полоса вдоль x, у которой текстура повторяется и по z (верх/низ блоков), склеивается с такой же в следующем ряду z —
  // прямоугольник вместо десятков полос: на ровной земле треугольников в разы меньше
  // Полоса бока — с такой же этажом выше: стена обрыва, ствол, крона — прямоугольниками. Свет и тень углов считаются по месту точки (lit.ts), вершины для них не нужны
  let rects = new Map<number, any>(), walls = new Map<number, any>(); const hue = (r: any, y: number) => { const f = env.info(r.q.mat, r.leaf); if (!f.kind) return 0; const a = env.rgb(f.kind, r.x, y, r.z), k = a[3] << 16 | a[4] << 8 | a[5], b = env.rgb(f.kind, r.az ? r.x : r.x + r.len - 1, y, r.az ? r.z + r.len - 1 : r.z); return k * 0x1000000 + (b[3] << 16 | b[4] << 8 | b[5]); };
  const wall = (o: any) => emit(o.q, o.x, o.y, o.z, o.lift, o.az ? 1 : o.len, o.az ? o.len : 1, o.yl);
  const flush = (r: any) => {
    if (r.q.gy && !r.lift && !r.under && !r.q.big && (r.az || !r.q.gz)) { const k = ((r.key * 17 + r.len) * 16 + r.x - X0) * 16 + r.z - Z0, o = walls.get(k), c = hue(r, r.y); if (o && o.y + o.yl === r.y && o.c === c) { o.yl++; return; } if (o) wall(o); r.yl = 1; r.c = c; walls.set(k, r); return; }
    if (r.az || !r.q.gz) return emit(r.q, r.x, r.y, r.z, r.lift, r.az ? 1 : r.len, r.az ? r.len : 1);
    const k = ((r.key * 17 + r.len) * 16 + r.x - X0) * SLAB + r.y - Y0, o = rects.get(k); // число до 2⁵³: ключ полосы, длина, место
    if (o && o.z + o.zl === r.z) { o.zl++; return; }
    if (o) emit(o.q, o.x, o.y, o.z, o.lift, o.len, o.zl); // тот же ключ — и under тот же
    r.zl = 1; rects.set(k, r);
  };
  // жидкость с неровной поверхностью — как LiquidBlockRenderer: углы по соседям, верх — «текущая» текстура по направлению течения,
  // бока — от низа до углов; грань к той же жидкости и к сплошному блоку не рисуется. Ровная (озеро из источников) — false: обычными гранями (склеиваются)
  const fq = { mat: null as any, p: new Array(12), n: [0, 0, 0], u: new Array(8) };
  const liquid = (t: any, x: number, y: number, z: number, lq: number, force = false, self?: boolean[]) => { // force — всегда своими гранями (вода в залитом блоке); self — грани, закрытые самим блоком
    const h = (X: number, Y: number, Z: number) => { const o = idAt(X, Y, Z); return Ft[o] === lq ? (Ft[idAt(X, Y + 1, Z)] === lq ? 1 : Fa[o] / 9) : Sd[o] ? -1 : 0; };
    const ov = t.overlay && [0, 1, 4, 5].some(d => Ov[nb[d]]); // у стекла и листвы бок воды — другой текстурой
    const cs = corners(h, x, y, z); if (!force && !ov && cs.every(v => Math.abs(v - 8 / 9) < 1e-4)) return false;
    const m = t.fq ||= { up: t.quads.find((q: any) => q.d === 'up')?.mat, side: t.quads.find((q: any) => q.d === 'north')?.mat, down: t.quads.find((q: any) => q.d === 'down')?.mat };
    const quad = (mat: any, n: number[], p: number[], u: number[], /** 16 — видна только с лица */ one = 0) => { if (!mat) return; fq.mat = mat; fq.n = n;
      // треугольники (0,3,2) и (0,2,1) должны смотреть по нормали (у непрозрачной лавы грань односторонняя) — иначе вершины 1 и 3 местами
      const ax = p[9] - p[0], ay = p[10] - p[1], az = p[11] - p[2], bx = p[6] - p[0], by = p[7] - p[1], bz = p[8] - p[2];
      const flip = (ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2] < 0, o = [0, flip ? 3 : 1, 2, flip ? 1 : 3];
      for (let v = 0; v < 4; v++) { for (let i = 0; i < 3; i++) fq.p[v * 3 + i] = p[o[v] * 3 + i]; fq.u[v * 2] = u[o[v] * 2]; fq.u[v * 2 + 1] = u[o[v] * 2 + 1]; }
      under = lq === 1 && pane(nb[DIRV.findIndex(v => v[0] === n[0] && v[1] === n[1] && v[2] === n[2])]) ? 32 | one : one; emit(fq, x, y, z, false, 1, 1); under = 0; };
    const [nw, ne, sw, se] = cs.map(v => v - .5);
    // как FluidRenderer: бока — на 0.001 внутрь клетки, низ (если рисуется) — на 0.001 выше: иначе грань воды лежит в одной плоскости
    // с гранью соседа (дверь, люк, забор, стекло) и они мерцают, споря за глубину
    const E = .001, dn = y > env.min && !self?.[3] && !(nb[3] && (O[nb[3]] || Oc[nb[3]] || Ft[nb[3]] === lq)), bo = dn ? -.5 + E : -.5; // пол сцены (низ мира) — как земля: низа нет
    // под глухим блоком поверхность снизу видна, только если рядом сверху (3×3) есть просвет — не вода и не глухой блок (FluidState.shouldRenderBackwardUpFace);
    // иначе под каменным козырьком в глубине висели тёмные водяные плёнки (заметил пользователь 2026-12-25)
    let gap = !O[nb[2]]; for (let i = 0; !gap && i < 9; i++) { const o = idAt(x - 1 + i % 3, y + 1, z - 1 + Math.floor(i / 3)); gap = !O[o] && Ft[o] !== lq; }
    if (Ft[nb[2]] !== lq && gap) { // верх
      const top = [-.5, nw - .001, -.5, -.5, sw - .001, .5, .5, se - .001, .5, .5, ne - .001, -.5];
      const own = (X: number, Y: number, Z: number) => { const o = idAt(X, Y, Z); return Ft[o] === lq ? Fa[o] / 9 : Ft[o] ? -1 : 0; };
      const fall = Fa[idAt(x, y, z)] === 8 && env.fall(idAt(x, y, z));
      const f = flowVec(own, (X, Y, Z) => { const o = idAt(X, Y, Z); return Ft[o] !== lq && !!Sd[o]; }, x, y, z, fall);
      if (!f[0] && !f[2]) quad(m.up, [0, 1, 0], top, [0, 1, 0, 0, 1, 0, 1, 1]);
      else { const a = Math.atan2(f[2], f[0]) - Math.PI / 2, sn = Math.sin(a) * .25, cn = Math.cos(a) * .25;
        quad(m.side, [0, 1, 0], top, [.5 - cn - sn, 1 - (.5 - cn + sn), .5 - cn + sn, 1 - (.5 + cn + sn), .5 + cn + sn, 1 - (.5 + cn - sn), .5 + cn - sn, 1 - (.5 - cn - sn)]); }
    }
    // бока: [сосед, нормаль, углы (x,z) слева и справа, их высоты]
    const a = .5 - E, sides: [number, number[], number[], number, number][] = [[5, [0, 0, -1], [-.5, -a, .5, -a], nw, ne], [4, [0, 0, 1], [.5, a, -.5, a], se, sw], [1, [-1, 0, 0], [-a, .5, -a, -.5], sw, nw], [0, [1, 0, 0], [a, -.5, a, .5], ne, se]];
    for (const [d, n, c, h1, h2] of sides) {
      const o = nb[d]; if (self?.[d] || o && (O[o] || Oc[o] || Ft[o] === lq)) continue;
      quad(ov && Ov[o] ? t.overlay : m.side, n, [c[0], h1, c[1], c[2], h2, c[3], c[2], bo, c[3], c[0], bo, c[1]], [0, 1 - (.5 - h1) * .5, .5, 1 - (.5 - h2) * .5, .5, .5, 0, .5], ov && Ov[o] ? 16 : 0); // ко льду, стеклу, листве — видна только с их стороны (FluidRenderer: isOverlay — без обратной грани)
    }
    if (dn) quad(m.down, [0, -1, 0], [-.5, bo, .5, .5, bo, .5, .5, bo, -.5, -.5, bo, -.5], [0, 1, 1, 1, 1, 0, 0, 0]);
    return true;
  };
  return (c, cell) => {
    const b = Math.floor(cell / 16), q = cell - b * 16, ids = CELL[q]; X0 = c.x * CH + (q & 3) * 16; Y0 = b * SLAB; Z0 = c.z * CH + (q >> 2) * 16; cq0 = q; cy = b; tile = ((c.z & 3) << 2 | c.x & 3) << 12;
    groups = new Map(); inst = new Map(); decos = new Map(); twigs = [0, 1, 2, 3].map(() => new Map()); runs = new Map(); rects = new Map(); walls = new Map(); into = groups; let dn0 = 0; // грани — в клетку
    // Внутри земли не видно почти ничего, и спрашивать у каждого блока шесть соседей долго: блоки строки — битами, закрытых со всех сторон отсеиваем по 16 сразу
    const qx = (q & 3) * 16, qz = (q >> 2) * 16, wx0 = c.x * CH + qx, wz0 = c.z * CH + qz;
    for (let h = 0, o = 0; h < SLAB + 2; h++) { const y = b * SLAB - 1 + h, l = y > env.cutY ? undefined : c.layers.get(y);
      for (let z = 0; z < 16; z++, o++) { let a = 0, d = 0, k = 0; if (l) for (let x = 0, i = (qz + z) * 64 + qx; x < 16; x++, i++) { const id = l[i]; if (id) { a |= 1 << x; if (Hd[id]) { d |= 1 << x; if (!C[id] || Ft[id]) k |= 1 << x; } } } SOME[o] = a; DEAF[o] = d; KEEP[o] = k; } }
    const wide = (y: number, z: number) => { let d = 0; for (let x = 0; x < 16; x++) if (Hd[idAt(wx0 + x, y, z)]) d |= 1 << x; return d; }, sure = !env.moving?.();
  for (let y = b * SLAB; y < b * SLAB + SLAB; y++) {
    const l = c.layers.get(y); if (!l || y > env.cutY) continue;
    const up = y + 1 > env.cutY ? null : c.layers.get(y + 1), dn = c.layers.get(y - 1);
    for (let row = 0, o = (y - b * SLAB + 1) * 16; row < 16; row++, o++) { let todo = SOME[o], s = DEAF[o];
      if (s) { for (let w = s; w; w &= w - 1) dn0++;
        let hid = s & DEAF[o - 16] & DEAF[o + 16] & ~KEEP[o]; if (hid && sure) { hid &= row ? DEAF[o - 1] : wide(y, wz0 - 1); if (hid) hid &= row < 15 ? DEAF[o + 1] : wide(y, wz0 + 16);
          if (hid & 0x7fff) hid &= s >> 1 | 0x8000; if (hid & 0xfffe) hid &= s << 1 | 1; if (hid & 1 && !Hd[idAt(wx0 - 1, y, wz0 + row)]) hid &= ~1; if (hid & 0x8000 && !Hd[idAt(wx0 + 16, y, wz0 + row)]) hid &= 0x7fff; todo &= ~hid; } }
    for (; todo; todo &= todo - 1) { const j = row * 16 + 31 - Math.clz32(todo & -todo), i = ids[j];
      const id = l[i]; cid = id; const crown = !!Lv?.[id]; leaf = crown && !cut;
      const lx = i & 63, lz = i >> 6, odd = env.bare(c.x * CH + lx, y, c.z * CH + lz);
      if (Ft[id] === 1 && !Lq[id]) { // залит водой (ступенька, плита, ламинария…): вода внутри — как источник
        const x = c.x * CH + lx, z = c.z * CH + lz, W = env.water;
        if (W) { for (let d = 0; d < 6; d++) nb[d] = idAt(x + DIRV[d][0], y + DIRV[d][1], z + DIRV[d][2]); if (y + 1 > env.cutY) nb[2] = 0; liquid(W, x, y, z, 1, true, selfFaces(T[id] || {})); }
      }
      if (!odd && !C[id] && !T[id].boxes?.length) { const x = c.x * CH + lx, z = c.z * CH + lz; plant(env.stamp(id), x, y, z); continue; } // трава, цветы, факелы — в общую сетку: по копии модели на вид выходили сотни команд видеокарте
      if (!odd && Bk[id] && !C[id]) { // ступеньки, заборы, плиты, бамбук — тоже в общую сетку, как в игре: копиями моделей выходила команда видеокарте на каждый вид в каждом куске, половина команд кадра в лесу, и рисовались грани, закрытые соседом
        const x = c.x * CH + lx, z = c.z * CH + lz, a2 = up ? up[i] : 0, a3 = dn ? dn[i] : 0; leaf = false; const t = T[id], tall: boolean[] = t.tall ??= t.quads.map(stacks);
        /** сколько таких же стоит над этим в той же клетке; под ним такой же — его бока уже нарисованы снизу */ const below = a3 === id && y > b * SLAB && !env.bare(x, y - 1, z); let high = 1; if (!below && t.tall1 !== false) { t.tall1 ??= tall.includes(true); if (t.tall1) while (y + high < b * SLAB + SLAB && y + high <= env.cutY && c.layers.get(y + high)?.[i] === id && !env.bare(x, y + high, z)) high++; }
        for (let k = 0; k < t.quads.length; k++) { const q = t.quads[k], d = q.di; if (tall[k]) { if (!below) emit(high > 1 ? stretch(q, high) : q, x, y, z, false, 1, 1); continue; } if (d >= 0) { const o = d === 2 ? a2 : d === 3 ? a3 : idAt(x + DIRV[d][0], y + DIRV[d][1], z + DIRV[d][2]); if (O[o] || Bk[id] > 1 && o === id && (d === 2 || d === 3)) continue; } emit(q, x, y, z, false, 1, 1); } continue; }
      if (odd || !C[id]) { const as = odd || id; let a = inst.get(as); if (!a) inst.set(as, a = []); a.push(c.x * CH + lx, y, c.z * CH + lz); continue; }
      // соседи; -1 — за краем куска (смотрим в соседний). Внутри земли ничего не видно — таких большинство, отсекаем сразу
      const a0 = lx < 63 ? l[i + 1] : -1, a1 = lx ? l[i - 1] : -1, a2 = up ? up[i] : 0, a3 = dn ? dn[i] : 0, a4 = lz < 63 ? l[i + 64] : -1, a5 = lz ? l[i - 64] : -1;
      if (a0 > 0 && a1 > 0 && a4 > 0 && a5 > 0 && O[a0] & O[a1] & O[a2] & O[a3] & O[a4] & O[a5]) continue;
      const x = c.x * CH + lx, z = c.z * CH + lz, t = T[id];
      nb[0] = a0 < 0 ? idAt(x + 1, y, z) : a0; nb[1] = a1 < 0 ? idAt(x - 1, y, z) : a1; nb[2] = a2; nb[3] = a3;
      nb[4] = a4 < 0 ? idAt(x, y, z + 1) : a4; nb[5] = a5 < 0 ? idAt(x, y, z - 1) : a5;
      if (O[nb[0]] && O[nb[1]] && O[nb[2]] && O[nb[3]] && O[nb[4]] && O[nb[5]]) continue;
      const lq = Lq[id], lift = !!lq && Ft[nb[2]] === lq; // вода под водой (и под залитым блоком) — до самого верха, без щелей
      if (lq && !lift && liquid(t, x, y, z, lq)) continue; // поверхность неровная (течение, край) — своими гранями
      // украшения внутри модели (пышная листва ресурспака — плоскости наискосок): у блока, со всех сторон закрытого такими же
      // или сплошными, их не видно — не рисуем (в кроне — тысячи); «Пышная листва: выкл» — у листвы не рисуем вовсе
      let open = 0; for (let d = 0; d < 6; d++) if (!(O[nb[d]] || nb[d] === id || crown && Lv![nb[d]])) open |= 1 << d; const inner = !open;
      const noDeco = inner || crown && look === 'own', tw = Lv?.[id] ? twigs[(lx >> 5) + (lz >> 5) * 2] : groups;
      if (crown && !inner && look === 'own') { const m = env.lushOf(t); if (m) { into = tw; leaf = false; const cq = cq0; lush(m, x, y, z, open, d => By[nb[d]] && !Lv![nb[d]], q => { cq0 = cq | (q.d | (q.spare ? 8 : 0)) << 4; emit(q, x, y, z, false, 1, 1); }); cq0 = cq; into = groups; leaf = !cut; } }
      for (let qi = 0; qi < t.quads.length; qi++) {
        let q = t.quads[qi]; if (!hook && (q.ctm || q.ov)) return null; // соединённые текстуры — на странице
        // вода на полу сцены — без низа, как на земле в игре
        if (q.di >= 0) { const o = nb[q.di]; if (o && (O[o] || o === id && !(cut && crown) || C[id] === 2 && C[o] === 2 && q.di !== 2 && q.di !== 3 || (crown || O[id]) && Hd[o] || !cut && crown && Lv![o] || /* прорези закрашены — внутри кроны граней нет; сквозные — есть, как в игре */ lq && (Ft[o] === lq || Oc[o])) || lq && q.di === 3 && y === env.min) continue; }
        else if (noDeco) continue; else { into = tw; leaf = false; off = !crown ? 0 : /* раздвигаем только веточки листвы: у кактуса между боками выходила щель (заметил пользователь 2027-01-02) */ ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0) % 7 * .003; q.ctm ? hook.ctm(q, x, y, z, lift) : emit(q, x, y, z, lift, 1, 1); into = groups; off = 0; leaf = crown && !cut; continue; } // внутренняя часть модели — всегда по одной
        if (q.ov) hook.ov(q, x, y, z, lift);
        if (lq && q.n[1] <= 0) q = q.wq ||= { ...q, p: q.p.map((v: number, i: number) => v - q.n[i % 3] * .001) }; // ровная вода: бока и низ — на 0.001 внутрь (как FluidRenderer), не мерцают с соседом
        if (q.ctm?.big) q = q.bigQ ||= { ...q, mat: q.ctm.big, big: q.ctm.n, ctm: null }; // repeat — тоже полосами: картинка привязана к миру
        else if (q.ctm) { hook.ctm(q, x, y, z, lift); continue; } // random: у каждого блока своя плитка — полосой не склеить
        // одинаковые грани подряд — одной полосой (текстура повторяется): по x, а боковые east/west — по z. Детали те же, треугольников в разы меньше
        const az = !q.gx && q.gz; if (!q.gx && !az) { emit(q, x, y, z, lift, 1, 1); continue; }
        under = lq === 1 && q.di >= 0 && pane(nb[q.di]) ? 32 : 0; const key = (((Lk[id] * 64 + qi) * 4 + (under ? 2 : 0) + (lift ? 1 : 0)) * 65) + (az ? lx + 1 : 0), r = runs.get(key), at = az ? lz : lx; // по z — своя полоса на каждый столбец x
        if (r && r.nx === at && r.y === y && (az ? r.x === x : r.z === z)) { r.len++; r.nx++; under = 0; continue; }
        if (r) { const was = leaf, now = under; leaf = r.leaf; under = r.under; flush(r); leaf = was; under = now; }
        runs.set(key, { q, x, y, z, lift, len: 1, nx: at + 1, az, key, leaf, under, zl: 1 }); under = 0;
      }
    } }
  }
    if (dn0 > 127 && dn0 < deaf.length) for (let i = 0; i < deaf.length; i++) deaf[i] = DEAF[16 + (i >> 4)] >> (i & 15) & 1; // иначе links ответит и так
    for (const r of runs.values()) { leaf = r.leaf; under = r.under; flush(r); }
    for (const o of rects.values()) { leaf = o.leaf; under = o.under; emit(o.q, o.x, o.y, o.z, o.lift, o.len, o.zl); }
    under = 0; for (const o of walls.values()) { leaf = o.leaf; wall(o); }
    leaf = false; under = 0;
    const done = (g: G, two: boolean, deco = false) => { const a = { p: g.p, u: g.u, c: g.c, n: g.n }; bySide(g, two, deco); if (a.p.length <= 1 << 18) spare.push(a); }, trim = (gs: Map<any, G>) => { for (const g of gs.values()) done(g, g.two); return gs; }; // в памяти — без запаса
    for (const g of decos.values()) done(g, true, true);
    return { groups: trim(groups), twigs: twigs.map(trim), deco: decos, inst, see: links(deaf, dn0) };
  };
}
