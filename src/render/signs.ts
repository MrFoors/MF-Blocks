// Текст на табличках (AbstractSignRenderer). Не как в игре: там каждая буква — свой прямоугольник, здесь сторона таблички — один прямоугольник с готовой картинкой
// (идея мода Signs Faster). Картинки — слои одного массива текстур, поэтому все таблички — один вызов отрисовки. Слой рисуется заново, только когда сменились текст, цвет,
// свечение или обводка. Пустая сторона, сторона спиной к камере, далёкая (буквы уже не прочесть) и вне экрана — не рисуется (идея FeyTweaks)
import { litPatch } from './lit.ts';
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { bes, beListeners, besLoaded } from '../core/world/bes.ts';
import { hangs, isSign, runs, sizeOf, yawOf, type Face, type Run, type Side, type Sign } from '../core/world/sign.ts';
import { world } from '../editor/edit.ts';
import { st } from '../client/state.ts';
import { fontReady, glyph, glyphs } from '../client/ui/font.ts';
import { cam, frameHooks, dist, renderer, scene } from './scene.ts';

const W = 96, H = 48, PX = W * H * 4, D = Math.PI / 180;
/** DyeColor.getTextColor */
const TINT: Record<string, number> = { white: 0xffffff, orange: 0xff681f, magenta: 0xff00ff, light_blue: 0x9ac0cd, yellow: 0xffff00, lime: 0xbfff00, pink: 0xff69b4, gray: 0x808080, light_gray: 0xd3d3d3, cyan: 0x00ffff, purple: 0xa020f0, blue: 0x0000ff, brown: 0x8b4513, green: 0x00ff00, red: 0xff0000, black: 0 };
export const NAMED: Record<string, number> = { black: 0, dark_blue: 0xaa, dark_green: 0xaa00, dark_aqua: 0xaaaa, dark_red: 0xaa0000, dark_purple: 0xaa00aa, gold: 0xffaa00, gray: 0xaaaaaa, dark_gray: 0x555555, blue: 0x5555ff, green: 0x55ff55, aqua: 0x55ffff, red: 0xff5555, light_purple: 0xff55ff, yellow: 0xffff55, white: 0xffffff };
const dim = (c: number) => [16, 8, 0].reduce((n, b) => n | Math.floor((c >> b & 255) * .4) << b, 0);
/** цвет букв и обводки (submitSignText, getDarkColor) */
export function inks(s: Side) { const c = TINT[s.color ?? 'black'] ?? 0, dark = !c && s.has_glowing_text ? 0xf0ebcc : dim(c); return { text: s.has_glowing_text ? c : dark, dark, always: !c }; }

/** первая строка, что влезла по ширине (Font.split: по пробелу, длинное слово — по букве) */
function fit(l: Run[], max: number) {
  const cs = l.flatMap(r => [...r.text].map(c => ({ c, r }))), nl = cs.findIndex(q => q.c === '\n'); let w = 0, gap = -1; if (nl >= 0) cs.length = nl;
  for (let i = 0; i < cs.length; i++) { if (cs[i].c === ' ') gap = i; w += glyph(cs[i].c).adv + +!!cs[i].r.bold; if (w > max) return cs.slice(0, gap >= 0 ? gap : i); } return cs;
}
/** картинка стороны: середина текста — в (48, 24); фон прозрачный, но цвета букв — чтобы вдали не было каймы */
export function paint(s: Side, state: string, edge: boolean) {
  const out = new Uint8Array(PX), { text, dark } = inks(s), { line, width } = sizeOf(state), names = (k: string) => (mc.NAMES as Record<string, string>)[k] ?? k;
  const bg = edge ? dark : text; for (let i = 0; i < PX; i += 4) { out[i] = bg >> 16; out[i + 1] = bg >> 8; out[i + 2] = bg; }
  const dots: [number, number, number][] = [];
  s.messages.forEach((m, n) => {
    const cs = fit(runs(m, names), width), w = cs.reduce((a, q) => a + glyph(q.c).adv + +!!q.r.bold, 0), top = H / 2 + n * line - 2 * line; let x = W / 2 - Math.floor(Math.ceil(w) / 2);
    for (const { c, r } of cs) {
      const g = glyph(c), col = r.color ? NAMED[r.color] ?? (parseInt(r.color.replace('#', ''), 16) || 0) : text, adv = g.adv + +!!r.bold, base = top + 7;
      for (const [rx, ry, rw, rh] of g.rects) for (let j = Math.round(base - ry - rh); j < Math.round(base - ry); j++) for (let i = Math.round(rx); i < Math.round(rx + rw); i++) for (let b = 0; b <= +!!r.bold; b++) dots.push([x + i + b + (r.italic ? Math.round((base - 3 - j) / 4) : 0), j, col]);
      if (r.underlined) for (let i = -1; i < adv; i++) dots.push([x + i, top + 8, col]); if (r.strikethrough) for (let i = -1; i < adv; i++) dots.push([x + i, top + 3, col]); x += Math.round(adv);
    } });
  const put = (x: number, y: number, c: number) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; out[i] = c >> 16; out[i + 1] = c >> 8; out[i + 2] = c; out[i + 3] = 255; };
  if (edge) for (const [x, y] of dots) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) put(x + a, y + b, dark); // Font.drawInBatch8xOutline
  for (const [x, y, c] of dots) put(x, y, c); return out;
}

/** прямоугольник с буквами, с запасом в точку */
function bounds(a: Uint8Array): [number, number, number, number] {
  let x0 = W, y0 = H, x1 = 0, y1 = 0; for (let i = 3, n = 0; i < PX; i += 4, n++) if (a[i]) { const x = n % W, y = n / W | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < x0) return [0, 0, 0, 0]; x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); return [x0, y0, Math.min(W, x1 + 2) - x0, Math.min(H, y1 + 2) - y0];
}
// ─── массив картинок ───
let cap = 64, data = new Uint8Array(PX * cap), tex = make(), free: number[] = [], top = 0; const uni = { value: tex }, fresh = new Set<number>();
function make() { const t = new THREE.DataArrayTexture(data as any, W, H, cap); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }
function take(): number {
  if (free.length) return free.pop()!; if (top < cap) return top++;
  const max = Math.min(2048, renderer.capabilities.isWebGL2 ? (renderer.getContext() as WebGL2RenderingContext).getParameter(WebGL2RenderingContext.MAX_ARRAY_TEXTURE_LAYERS) : 256);
  const spare = cap >= 512 || cap >= max ? all.find(q => q.slot >= 0 && !q.seen) : undefined; if (spare) { const n = spare.slot; spare.slot = -1; return n; } // ту, что не видно
  if (cap >= max) return -1; const d = new Uint8Array(PX * (cap = Math.min(max, cap * 2))); d.set(data); data = d; tex.dispose(); uni.value = tex = make(); fresh.clear(); return top++;
}
/** изменённые слои со своими мип-картами — в видеокарту; остальные не трогаем (как texarr.ts) */
function flush() {
  if (!fresh.size) return; const p: any = renderer.properties.get(tex), gl = renderer.getContext() as WebGL2RenderingContext; if (!p.__webglTexture || p.__version !== tex.version) { tex.needsUpdate = true; fresh.clear(); return; } // ещё не там — зальётся целиком
  renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, p.__webglTexture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  for (const l of fresh) { let w = W, h = H, px = data.subarray(l * PX, (l + 1) * PX);
    for (let m = 0; ; m++) { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, m, 0, 0, l, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (w === 1 && h === 1) break;
      const a = Math.max(1, w >> 1), b = Math.max(1, h >> 1), q = new Uint8Array(a * b * 4); for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) for (let c = 0; c < 4; c++) { const at = (i: number, j: number) => px[(Math.min(h - 1, y * 2 + j) * w + Math.min(w - 1, x * 2 + i)) * 4 + c]; q[(y * a + x) * 4 + c] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4; }
      px = q; w = a; h = b; } }
  fresh.clear();
}

// ─── стороны ───
type Plate = { k: string, f: Face, side: Side, state: string, /** середина текста и нормаль */ at: THREE.Vector3, n: THREE.Vector3, m: THREE.Matrix4, /** пиксель шрифта в блоках */ px: number, slot: number, /** обведён */ edge: boolean, want: boolean, /** где в картинке буквы: x, y, ширина, высота (точки) — остальное не рисуем */ crop: [number, number, number, number], seen: boolean, y: number };
let all: Plate[] = [], stale = true; const plates = new Map<string, Plate[]>(), again = new Set<string>();
const drop = (k: string) => { for (const p of plates.get(k) ?? []) if (p.slot >= 0) free.push(p.slot); plates.delete(k); };
function build(k: string) {
  drop(k); const d = bes.get(k) as Sign | undefined, s = world.get(k); if (!d || !isSign(s)) return; const [x, y, z] = k.split(',').map(Number), l: Plate[] = [], hang = hangs(s), wall = !hang && /_wall_sign\b/.test(s), a = yawOf(s);
  for (const f of ['front_text', 'back_text'] as const) { const side = d[f]; if (!side || !side.messages.some(m => runs(m).some(r => r.text))) continue; // createWall/GroundTransformation, HangingSignRenderer
    const m = new THREE.Matrix4().makeTranslation(x, y + (hang ? .4375 - .3125 : 0), z).multiply(new THREE.Matrix4().makeRotationY(-a * D)), px = hang ? .0140625 : .010416667;
    if (wall) m.multiply(new THREE.Matrix4().makeTranslation(0, -.3125, -.4375)); if (f === 'back_text') m.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    m.multiply(hang ? new THREE.Matrix4().makeTranslation(0, -.32, .073) : new THREE.Matrix4().makeTranslation(0, .33333334, .046666667)); const e = m.elements;
    l.push({ k, f, side, state: s, at: new THREE.Vector3(e[12], e[13], e[14]), n: new THREE.Vector3(e[8], e[9], e[10]), m, px, slot: -1, edge: false, want: false, crop: [0, 0, W, H], seen: false, y }); }
  if (l.length) plates.set(k, l);
}
const reset = () => { free = []; top = 0; plates.clear(); again.clear(); for (const [k, d] of bes) if ('front_text' in d || 'back_text' in d) again.add(k); stale = true; };
beListeners.add(k => { if (plates.has(k) || bes.get(k) && ('front_text' in bes.get(k)! || 'back_text' in bes.get(k)!)) { again.add(k); stale = true; } }); besLoaded.add(reset); fontReady.add(reset);

// ─── один вызов на все таблички ───
let room = 0, mesh: THREE.InstancedMesh | null = null, layer: THREE.InstancedBufferAttribute, glow: THREE.InstancedBufferAttribute, crop: THREE.InstancedBufferAttribute; const quad = new THREE.Matrix4();
// смешивание есть, но рисуется вместе с непрозрачным (после доски, до воды и стекла): transparent = false + CustomBlending
const mat = new THREE.MeshLambertMaterial({ blending: THREE.CustomBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, map: (() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; })() });
mat.customProgramCacheKey = () => 'sign'; // свой ключ: у обычных материалов он общий (lit.ts) — вместо текста был белый прямоугольник
mat.onBeforeCompile = (s, r) => { litPatch(s, r);
  s.uniforms.mapArr = uni; s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nattribute float layer, glow; attribute vec4 crop; varying float vLayer, vGlow;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvLayer = layer; vGlow = glow; vMapUv = (crop.xy + uv * crop.zw) / vec2(96., 48.);');
  s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', 'uniform highp sampler2DArray mapArr; varying float vLayer, vGlow;').replace('#include <map_fragment>', 'vec4 tc = texture(mapArr, vec3(vMapUv, vLayer)); if (tc.a < .02) discard; diffuseColor *= tc;')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vGlow; diffuseColor.rgb *= 1. - vGlow;').replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight, tc.a);');
};
function grow(n: number) {
  if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.dispose(); } room = Math.max(64, room * 2, n); const g = new THREE.PlaneGeometry(1, 1), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  g.setAttribute('layer', layer = new THREE.InstancedBufferAttribute(new Float32Array(room), 1)); g.setAttribute('glow', glow = new THREE.InstancedBufferAttribute(new Float32Array(room), 1)); g.setAttribute('crop', crop = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4)); mesh = new THREE.InstancedMesh(g, mat, room); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 2; /* после вырезанных кусков — доска среди них */ scene.add(mesh);
}
const fr = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), .7), to = new THREE.Vector3(), was = new THREE.Matrix4(); let cut = NaN, far = -1;
/** для замера: сколько сторон нарисовано и сколько картинок перерисовано */
export const signStats = { shown: 0, painted: 0, ms: 0 };
frameHooks.push(Object.assign(() => {
  if (stale) { for (const k of again) build(k); again.clear(); all = [...plates.values()].flat(); }
  cam.updateMatrixWorld(); pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (!stale && pv.equals(was) && cut === st.cutY && far === dist()) return false;
  if (!all.length) { if (mesh) mesh.visible = false; was.copy(pv); stale = false; signStats.shown = 0; return false; }
  const t0 = performance.now(); was.copy(pv); cut = st.cutY; far = dist(); stale = false; fr.setFromProjectionMatrix(pv); if (glyphs.size < 3) return false; // шрифт ещё не готов — придёт fontReady
  const px = renderer.domElement.height * cam.projectionMatrix.elements[5] / 2; let left = 8, n = 0; const show: Plate[] = [], wait: Plate[] = []; // px — точек экрана на блок в метре от глаз
  for (const p of all) {
    if (world.get(p.k) !== p.state) { again.add(p.k); stale = true; } // повернули или сломали
    to.subVectors(cam.position, p.at); const d = to.length(); p.seen = p.y <= st.cutY && to.dot(p.n) > 0 && d < Math.min(64, p.px * px * 4) && (!dist() || d < dist()) && fr.intersectsSphere(ball.set(p.at, .7) as THREE.Sphere); if (!p.seen) continue; // буква меньше четверти точки — не прочесть
    const edge = !!p.side.has_glowing_text && (inks(p.side).always || d < 16); if (p.slot >= 0 && p.edge === edge) show.push(p); else if (p.slot >= 0) { show.push(p); wait.push(p); } else wait.push(p); p.want = edge;
  }
  for (const p of wait) { if (!left) { stale = true; break; } // по восемь картинок за кадр — без рывка
    if (p.slot < 0) { const s = take(); if (s < 0) continue; p.slot = s; show.push(p); } p.edge = p.want; const pic = paint(p.side, p.state, p.edge); p.crop = bounds(pic); data.set(pic, p.slot * PX); fresh.add(p.slot); left--; signStats.painted++; }
  if (show.length > room || !mesh) grow(show.length);
  for (const p of show) { const [x, y, w, h] = p.crop; quad.makeScale(w * p.px, h * p.px, 1).setPosition((x + w / 2 - W / 2) * p.px, (H / 2 - y - h / 2) * p.px, 0).premultiply(p.m); mesh!.setMatrixAt(n, quad); crop.setXYZW(n, x, y, w, h); layer.array[n] = p.slot; glow.array[n++] = +!!p.side.has_glowing_text; }
  mesh!.count = n; mesh!.visible = n > 0; mesh!.instanceMatrix.needsUpdate = layer.needsUpdate = glow.needsUpdate = crop.needsUpdate = true; flush(); signStats.shown = n; signStats.ms = performance.now() - t0; return stale;
}, { tag: 'таблички' }));
if ((import.meta as any).env?.DEV) (globalThis as any).mfbSigns = signStats;
