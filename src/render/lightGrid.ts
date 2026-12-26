// Окно света вокруг камеры: объёмная картинка по точке на клетку, повторяется по кругу — камера идёт, переписываются только новые коробки 16×16×16.
// Свет считает ядро (core/world/light.ts) и присылает: сразу весь, потом что сменилось. Правка блока переписывает несколько коробок, куски не пересобираются.
import * as THREE from 'three';
import { LightCopy, type Sent } from '../core/world/light.ts';
import { damp } from '../core/world/support.ts';
import { ck, ckXZ } from '../core/world/world.ts';
import { coreHooks, sendLight, world } from '../editor/edit.ts';
import { me } from '../client/item/item.ts';
import { SOLO } from '../client/state.ts';
import { early, lit, litColor } from './lit.ts';
import { bench, cam, controls, dist, frameHooks, gfx, hand, renderer } from './scene.ts';

const B = 16, H = 128, copy = new LightCopy(), todo = new Set<string>(), buf = new Uint16Array(B * B * B);
let W = 0, tex: THREE.Data3DTexture | null = null, mid: number[] | null = null, got = false, on = false, last = 0;
let deaf = new Uint8Array(0); // глухие состояния — по номеру палитры
const solid = (id: number) => { if (id >= deaf.length) { const o = deaf.length, n = new Uint8Array(world.pal.length); n.set(deaf); deaf = n; for (let i = o; i < n.length; i++) deaf[i] = damp(world.pal[i]) >= 15 ? 1 : 0; } return deaf[id]; };

/** клетки: небо, блоки, открыта — по 4 бита */
function fill(x: number, y: number, z: number) {
  const c = world.chunks.get(ck(x >> 6, z >> 6)), at = (z & 63) << 6 | (x & 63); let same = true;
  for (let h = 0; h < B; h++) { const l = copy.layer(x >> 6, z >> 6, y + h), ids = c?.layers.get(y + h), dark = y + h < world.min, none = !c && world.endless; // куска ещё нет — как глухой: в среднее не входит
    for (let j = 0; j < B; j++) for (let i = 0, a = at + j * 64, o = (j * B + h) * B; i < B; i++, a++, o++) { const v = dark ? 0 : l ? l[a] : 240, p = v << 8 | (ids && solid(ids[a]) ? 0 : 240); buf[o] = none ? 0 : p; if (none || p !== 0xf0f0) same = false; } }
  return same;
}
function put(k: string) {
  const [bx, by, bz] = k.split(',').map(Number), gl = renderer.getContext() as WebGL2RenderingContext, m = (v: number, n: number) => ((v * B) % n + n) % n;
  fill(bx * B, by * B, bz * B); renderer.state.bindTexture(gl.TEXTURE_3D, (renderer.properties.get(tex) as any).__webglTexture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texSubImage3D(gl.TEXTURE_3D, 0, m(bx, W), m(by, H), m(bz, W), B, B, B, gl.RGBA, gl.UNSIGNED_SHORT_4_4_4_4, buf); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
}
const inside = (bx: number, by: number, bz: number, c = mid) => !!c && bx >= c[0] - W / 2 / B && bx < c[0] + W / 2 / B && by >= c[1] - H / 2 / B && by < c[1] + H / 2 / B && bz >= c[2] - W / 2 / B && bz < c[2] + W / 2 / B;
const want = (x: number, y: number, z: number) => { const a = x >> 4, b = y >> 4, c = z >> 4; if (inside(a, b, c)) todo.add(`${a},${b},${c}`); };
function window(c: number[], from: number[] | null) { // все коробки окна, которых в прежнем не было
  mid = c; const r = W / 2 / B, h = H / 2 / B; for (const k of todo) { const [a, b, d] = k.split(',').map(Number); if (!inside(a, b, d)) todo.delete(k); }
  for (let x = c[0] - r; x < c[0] + r; x++) for (let y = c[1] - h; y < c[1] + h; y++) for (let z = c[2] - r; z < c[2] + r; z++) if (!from || !inside(x, y, z, from)) todo.add(`${x},${y},${z}`);
  lit.litMid.value.set(c[0] * B - .5, c[1] * B - .5, c[2] * B - .5); lit.litHalf.value.set(W / 2 - B - 1, H / 2 - B - 1, W / 2 - B - 1);
}
// ─── СТОЛБЦЫ — свет за окном (lit.ts: litCol). Раньше там было открытое небо, и дно моря дальше 47 блоков вниз светлело пятнами (заметил пользователь 2026-12-25) ───
const CW = 512, cols = new Uint8Array(CW * CW * 4), colTex = lit.litCol.value = new THREE.DataTexture(cols, CW, CW), colTodo = new Set<number>(), owner = new Map<number, number>(); colTex.needsUpdate = true;
const slot = (x: number, z: number) => (x & 7) << 3 | z & 7; let colAt = '', colNew = false, colT = 0;
function columns(k: number) {
  const c = world.chunks.get(k), [cx, cz] = ckXZ(k); owner.set(slot(cx, cz), c ? k : -1); const ys = c ? [...c.layers.keys()].sort((a, b) => b - a) : [], floor = new Int16Array(4096).fill(-1), roof = new Int16Array(4096).fill(-1); let left = 4096;
  for (const y of ys) { const l = c!.layers.get(y)!, h = y - world.min + 1; for (let i = 0; i < 4096; i++) { if (floor[i] >= 0 || !l[i]) continue; if (solid(l[i])) { floor[i] = h; left--; } else if (roof[i] < 0 && dims(l[i])) roof[i] = h; } if (!left) break; }
  for (let i = 0; i < 4096; i++) { const o = (((cz & 7) * 64 + (i >> 6)) * CW + (cx & 7) * 64 + (i & 63)) * 4, f = Math.max(0, floor[i]); cols[o] = f & 255; cols[o + 1] = f >> 8; cols[o + 2] = Math.min(255, Math.max(0, roof[i] - f)); }
  colNew = true;
}
/** поменялся блок — пересчитать один столбец, а не 4096 */
const colOne = new Map<number, Set<number>>(), hot = new Set<string>();
function column(k: number, i: number) {
  const [cx, cz] = ckXZ(k), c = world.chunks.get(k); if (!c || owner.get(slot(cx, cz)) !== k) return; let floor = 0, roof = -1;
  for (let y = world.maxY(); y >= world.min; y--) { const id = c.layers.get(y)?.[i]; if (!id) continue; if (solid(id)) { floor = y - world.min + 1; break; } if (roof < 0 && dims(id)) roof = y - world.min + 1; }
  const o = (((cz & 7) * 64 + (i >> 6)) * CW + (cx & 7) * 64 + (i & 63)) * 4; cols[o] = floor & 255; cols[o + 1] = floor >> 8; cols[o + 2] = Math.min(255, Math.max(0, roof - floor)); colNew = true;
}
early.push(() => { if (hot.size && hot.size < 9 && tex && got) for (const k of hot) if (todo.delete(k)) put(k); hot.clear(); }); // сломал — свет в том же кадре; много сразу — как обычно, понемногу
const dim: boolean[] = [], dims = (id: number) => dim[id] ??= damp(world.pal[id]) > 0 || /^minecraft:(water|bubble_column|kelp|seagrass|tall_seagrass)\b/.test(world.pal[id]);
function colStep(now: number) { // кусок-два за кадр; картинка 1 МБ — не чаще 5 раз в секунду
  const cx = Math.floor(cam.position.x / 64), cz = Math.floor(cam.position.z / 64), at = cx + ',' + cz + ',' + world.min; lit.litMin.value = world.min;
  if (at !== colAt) { colAt = at; for (let x = cx - 4; x < cx + 4; x++) for (let z = cz - 4; z < cz + 4; z++) { const k = ck(x, z); if (owner.get(slot(x, z)) !== k && world.chunks.has(k)) colTodo.add(k); } }
  for (const [k, s] of colOne) { if (s.size > 64) colTodo.add(k); else if (!colTodo.has(k)) for (const i of s) column(k, i); } colOne.clear();
  let n = 0; for (const k of colTodo) { colTodo.delete(k); const [x, z] = ckXZ(k); if (x < cx - 4 || x >= cx + 4 || z < cz - 4 || z >= cz + 4) continue; columns(k); if (++n > 1) break; }
  if (colNew && now - colT > 200) { colNew = false; colT = now; colTex.needsUpdate = true; }
}
function chunk(k: number) { if (!mid) return; const [x, z] = ckXZ(k), h = H / 2 / B; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let y = mid[1] - h; y < mid[1] + h; y++) want(x * 64 + i * B, y * B, z * 64 + j * B); }

world.lit = { mark(x, y, z, a, b) { if (!on) return; if (solid(a) !== solid(b)) { if (!solid(b)) copy.open(x, y, z); want(x, y, z); hot.add(`${x >> 4},${y >> 4},${z >> 4}`); } if (solid(a) !== solid(b) || dims(a) !== dims(b)) { const k = ck(x >> 6, z >> 6); let s = colOne.get(k); if (!s) colOne.set(k, s = new Set()); s.add((z & 63) << 6 | (x & 63)); } }, reset(k) { if (on) if (k !== undefined) colTodo.add(k); else { owner.clear(); colAt = ''; cols.fill(0); colNew = true; } if (!on || !mid) return; if (k !== undefined) chunk(k); else window(mid, null); } };
coreHooks.light = (e: Sent) => {
  if (!on) return; copy.apply(e); got = true; if (e.all) { if (mid) window(mid, null); return; }
  for (const [cx, cz, y, q] of e.list) if (q >= 0) want(cx * 64 + (q & 3) * B, y, cz * 64 + (q >> 2) * B); else if (q === -2) chunk(ck(cx, cz)); else for (let i = 0; i < 16; i++) want(cx * 64 + (i & 3) * B, y, cz * 64 + (i >> 2) * B);
};
// видеокарта забыла картинки (телефон был в фоне) — окно заново, свет у нас остался
renderer.domElement.addEventListener('webglcontextrestored', () => { tex = null; W = 0; });
const OUT = [1, 1, 1];
/** какого цвета свет в точке сцены (частицы); own — сколько светит сама, 0…15: прибавить к свету блоков. Динамические источники — тоже */
export function shineAt(x: number, y: number, z: number, own = 0) {
  if (!lit.litOn.value) { OUT[0] = OUT[1] = OUT[2] = 1; return OUT; } if (own >= 15) return litColor(15, 15, OUT);
  const v = copy.at(Math.round(x), Math.round(y), Math.round(z)); let b = (v & 15) + own;
  for (let i = 0; i < lit.litN.value; i++) { const s = lit.litSrc.value[i]; b = Math.max(b, s.w * 15 - Math.hypot(s.x - x, s.y - y, s.z - z)); } return litColor(v >> 4, b, OUT);
}
/** для замера: включить свет и без прогулки; сколько коробок ждёт, сколько времени ушло */
export const grid = { force: false, ms: 0, boxes: 0, left: () => got ? todo.size : -1, mb: () => W * W * H * 2 / 1048576, /** переписать всё в r клетках от точки */ near(p: number[], r: number) { for (let x = p[0] - r >> 4; x <= p[0] + r >> 4; x++) for (let y = p[1] - r >> 4; y <= p[1] + r >> 4; y++) for (let z = p[2] - r >> 4; z <= p[2] + r >> 4; z++) want(x * B, y * B, z * B); } };
frameHooks.push(Object.assign(now => {
  const need = gfx.light !== false && (!!me.w || !!SOLO) || grid.force, dt = Math.min(100, now - last); last = now;
  if (need !== on) { on = need; got = false; mid = null; todo.clear(); sendLight(on); owner.clear(); colAt = ''; if (!on) { lit.litOn.value = 0; copy.apply({ all: true, min: 0, list: [] }); tex?.dispose(); tex = null; W = 0; lit.litT.value = lit.none; } }
  if (!on || !got || renderer.getContext().isContextLost()) return on;
  colStep(now); const w = Math.max(128, Math.min(256, Math.ceil((2 * (dist() || 256) + 32) / 32) * 32)); // за окном — открытое небо
  if (w !== W) { W = w; tex?.dispose(); tex = new THREE.Data3DTexture(new Uint16Array(W * W * H).fill(0xf0f0) as any, W, H, W); tex.type = THREE.UnsignedShort4444Type; tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 2; tex.needsUpdate = true;
    lit.litT.value = tex; lit.litSize.value.set(W, H, W); renderer.initTexture(tex); (tex.image as any).data = null; mid = null; }
  const eye = grid.force ? controls.target : cam.position, c = [eye.x, eye.y, eye.z].map(/* в замере камера летает вокруг — окно стоит на месте */ v => Math.round((v + .5) / B)); if (!mid || c.some((v, i) => v !== mid![i])) window(c, mid);
  if (todo.size) { const t0 = performance.now(), near = todo.size > 64 ? [...todo].map(k => { const p = k.split(',').map(Number); return [(p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2, k] as [number, string]; }).sort((a, b) => a[0] - b[0]).slice(0, 512).map(e => e[1]) : [...todo];
    for (const k of near) { put(k); todo.delete(k); grid.boxes++; if (performance.now() - t0 > (lit.litOn.value ? 4 : 12)) break; } grid.ms += performance.now() - t0; }
  if (lit.litOn.value < 1 && (lit.litOn.value || todo.size < W * W * H / B ** 3 / 2)) lit.litOn.value = Math.min(1, lit.litOn.value + dt / 250); // темнота — не рывком
  if (hand.on) lit.litAt.value.set(cam.position.x, cam.position.y, cam.position.z, 0);
  return !!todo.size || lit.litOn.value < 1 || bench.on;
}, { tag: 'свет' }));
