import { litPatch } from './lit.ts';
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { scene, frameHooks, cam, crowd } from './scene.ts';
import { beat } from './prof.ts';
import { sparks } from './mob/view.ts';
import { geo as mobGeo, load as mobSkin } from './mob/skins.ts';
import { windObj } from './windCharge.ts';
import { skullObj } from './witherSkull.ts';
import { bulletObj } from './shulkerBullet.ts';
import { fangsObj } from './fangs.ts';
import { SHINY } from '../core/player/inventory.ts';
import { flame, flicker } from './mob/flame.ts';
import { chartOf, framedChart } from './item/chart.ts';
import { ROT, DIR, type Ent, type Variant } from '../core/world/entities.ts';

// ─── СУЩНОСТИ В СЦЕНЕ ────────────────────────────────────────────────────
// Хранилище (id → Ent) и их модели. Меняются только через историю (edit.ts: ключи «e:<id>»), поэтому отмена работает как у блоков
export const ents = new Map<number, Ent>();
export const entGroup = new THREE.Group(); scene.add(entGroup);
export const hooks = { change: () => {} }; // save.ts: сохранить
let nextId = 1, gen = 0;
export const newId = () => nextId++;
export const vmap = (): Map<string, Variant> => new Map((mc.PAINTINGS || []).map(v => [v.id, v]));
const objs = new Map<number, THREE.Object3D>();
const sent = new WeakSet<THREE.Texture>(); // текстура модели в основной сцене ещё не была (куски мира — из массива текстур): загрузить
export const meshes = (tpl: any) => { const g = new THREE.Group(); for (const p of tpl.parts) { const t = (p.mat as any).map; if (t && !sent.has(t)) { t.needsUpdate = true; sent.add(t); } g.add(new THREE.Mesh(p.geo, p.mat)); } return g; };
const D = Math.PI / 180, HIDE = new THREE.MeshBasicMaterial({ visible: false });
const turn = (r: { x?: number, y?: number }) => new THREE.Matrix4().makeRotationY(-(r.y || 0) * D).multiply(new THREE.Matrix4().makeRotationX(-(r.x || 0) * D)); // как в mc.ts build()

export function setEnt(id: number, e: Ent | null) {
  if (e) { ents.set(id, e); if (id >= nextId) nextId = id + 1; } else ents.delete(id);
  draw(id); hooks.change();
}
export function loadEnts(list: Ent[]) {
  for (const id of [...objs.keys()]) { entGroup.remove(objs.get(id)!); objs.delete(id); }
  ents.clear(); nextId = 1; for (const e of list || []) { ents.set(e.id, e); if (e.id >= nextId) nextId = e.id + 1; }
  gen++; for (const id of ents.keys()) draw(id);
}
export const dumpEnts = () => [...ents.values()];

async function draw(id: number) {
  const old = objs.get(id); if (old) { entGroup.remove(old); objs.delete(id); }
  const e = ents.get(id); if (!e) return;
  const g0 = gen, o = new THREE.Group(); o.userData.id = id; o.position.set(e.pos[0], e.pos[1], e.pos[2]);
  objs.set(id, o); entGroup.add(o);
  const r = ROT[e.facing] || {};
  { // невидимая пластина по размеру — попасть пальцем можно сразу, пока модель ещё грузится
    const v = e.type === 'painting' ? (vmap().get(e.variant!) || { w: 1, h: 1 }) : { w: 1, h: 1 }, k = e.type === 'painting' ? 0 : 2 / 16;
    const hit = new THREE.Mesh(new THREE.BoxGeometry(v.w - 2 * k, v.h - 2 * k, 1 / 16).translate((v.w - 1) / 2, (v.h - 1) / 2, .5 - 1 / 32), HIDE);
    hit.matrixAutoUpdate = false; hit.matrix.copy(turn(r)); o.add(hit);
  }
  try {
    if (e.type === 'painting') {
      await mc.loadPaintings(); const v = vmap().get(e.variant!) || { w: 1, h: 1, asset: 'kebab' };
      o.add(meshes(await mc.paintTpl(v.asset, v.w, v.h, r)));
    } else {
      const map = chartOf(e.item); o.add(meshes(await mc.modelTpl('block/' + e.type + (map === null ? '' : '_map'), r)));
      if (map !== null) { const at = new THREE.Group(); at.add(framedChart(map, e.rot || 0)); at.matrixAutoUpdate = false; at.matrix.copy(turn(r)); o.add(at); }
      else if (e.item) o.add(await itemObj(e.item, e.rot || 0, r));
    }
  } catch (err) { mc.noteErr(err); }
  if (gen !== g0 || objs.get(id) !== o) entGroup.remove(o); // пока грузилось — сущность уже поменяли
}
/** особые модели (шалкер, сундук, щит, флаг, голова) выгружены уже повёрнутыми для значка — снять этот поворот: дальше их ставит display руки, рамки, земли */
const unGui = async (name: string, s: any) => s.layers?.some((L: any) => L.slot) ? mc.dispM(await mc.itemDisplay(name, 'gui')).invert() : null;
// предмет в рамке — как ItemFrameRenderer в игре: в 1/16 от стены (у задника рамки), поворот rot × 45° по часовой,
// уменьшен вдвое и ещё по display.fixed модели (блок — до четверти блока, плоский предмет — полблока, развёрнут к зрителю)
async function itemObj(name: string, rot: number, r: { x?: number, y?: number }) {
  const [s, fx]: any = await Promise.all([mc.iconSource(name, undefined, 'fixed'), mc.itemFixed(name)]), m = new THREE.Group(), un = await unGui(name, s);
  if (s.flat) {
    const t = mc.flatTexture(s.flat);
    m.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: .5, side: THREE.DoubleSide })));
  } else for (const L of s.layers!) { const o = meshes(L.tpl); o.matrixAutoUpdate = false; o.matrix.copy(L.slot ? un! : L.local); m.add(o); } // в рамке — своя «fixed»; нарисованное игрой для слота — как есть
  const ro = fx.rotation || [0, 0, 0], sc = fx.scale || [1, 1, 1], tr = fx.translation || [0, 0, 0];
  m.rotation.set(ro[0] * D, ro[1] * D, ro[2] * D, 'XYZ'); m.scale.set(sc[0], sc[1], sc[2]); m.position.set(tr[0] / 16, tr[1] / 16, tr[2] / 16);
  const g = new THREE.Group(); g.add(m); g.scale.setScalar(.5); // как рамка в игре: × 0.5
  const inner = new THREE.Group(); inner.add(g); g.rotation.z = rot * Math.PI / 4; g.position.z = .4375; // +z — к стене (там задник рамки)
  const out = new THREE.Group(); out.add(inner); out.matrixAutoUpdate = false; out.matrix.copy(turn(r)); return out;
}
// сущность под пальцем: ближайшая модель на луче (без попадания — null)
export function entAt(ray: THREE.Raycaster) {
  const h = ray.intersectObject(entGroup, true)[0]; if (!h) return null;
  let o: THREE.Object3D | null = h.object; while (o && o.userData.id == null) o = o.parent;
  const e = o && ents.get(o.userData.id); return e ? { e, dist: h.distance } : null;
}
export { DIR };

// ─── ПРЕДМЕТЫ НА ЗЕМЛЕ (ядро: entity/items.ts) ───────────────────────────
// как ItemEntityRenderer: качается вверх-вниз (0…0.2) и крутится; модель — по display.ground (блок — четверть, плоский — половина)
export const drops = new Map<number, { o: THREE.Group, from: THREE.Vector3, to: THREE.Vector3, t: number, off: number, item: string, dir?: number[] | 'thrown', n: number, /** можно ударить: размер шара гаста, пули шалкера */ big?: number, /** подобран — летит к игроку копия (takeDrop) */ taken?: boolean }>();
/** стрела — модель игры (ArrowModel, текстура entity/projectiles/arrow 32×32): две скрещённые полоски 16×4 пикс. (x от −12 до 4, под 45° и 135°
 *  вокруг древка; текстура 16×5 — оперение у u=0, наконечник у u=16) и крестик оперения 5×5 сзади (x = −11, повёрнут на 45°, размер 0.8); всё ×0.9.
 *  +x — вперёд по полёту: наконечник на 0.225 впереди точки стрелы, хвост — на 0.675 позади. Не качается и не крутится */
async function arrowObj(kind = '') {
  const t: any = await mc.texture('entity/projectiles/arrow' + kind), pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
  const quad = (pts: THREE.Vector3[], uvs: number[][], m: THREE.Matrix4) => {
    const b = pos.length / 3, n = new THREE.Vector3().crossVectors(pts[1].clone().sub(pts[0]), pts[2].clone().sub(pts[0])).normalize().transformDirection(m);
    pts.forEach((p, k) => { const v = p.clone().applyMatrix4(m); pos.push(v.x, v.y, v.z); uv.push(uvs[k][0] / 32, 1 - uvs[k][1] / 32); nrm.push(n.x, n.y, n.z); });
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const a of [Math.PI / 4, Math.PI * 3 / 4]) // cross_1, cross_2: полоска в плоскости XY, повёрнута вокруг древка (x)
    quad([V(-12, -2, 0), V(4, -2, 0), V(4, 2, 0), V(-12, 2, 0)], [[0, 5], [16, 5], [16, 0], [0, 0]], new THREE.Matrix4().makeRotationX(a));
  quad([V(0, -2.5, -2.5), V(0, -2.5, 2.5), V(0, 2.5, 2.5), V(0, 2.5, -2.5)], [[0, 10], [5, 10], [5, 5], [0, 5]], // back: квадрат поперёк древка
    new THREE.Matrix4().makeTranslation(-11, 0, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 4)).multiply(new THREE.Matrix4().makeScale(.8, .8, .8)));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx); g.scale(.9 / 16, .9 / 16, .9 / 16);
  const m = new THREE.Group(); m.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t, alphaTest: .5, side: THREE.DoubleSide }))); return m;
}
/** шар опыта (ExperienceOrbRenderer): картинка по числу очков (клетка 16×16 из 64×64), 0.3 блока, переливается зелёным и жёлтым */
const ORB = [3, 7, 17, 37, 73, 149, 307, 617, 1237, 2477];
async function orbObj(value: number) {
  const i = ORB.filter(v => value >= v).length, g = new THREE.PlaneGeometry(.3, .3), u = g.attributes.uv; for (let k = 0; k < 4; k++) u.setXY(k, (i % 4 + u.getX(k)) / 4, 1 - ((i >> 2) + 1 - u.getY(k)) / 4);
  g.translate(0, .175, 0); const m = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ map: await mc.texture('entity/experience/experience_orb'), transparent: true, alphaTest: .1, depthWrite: false }), o = new THREE.Mesh(g, mat);
  o.onBeforeRender = () => { const a = performance.now() / 100; mat.color.setRGB((Math.sin(a) + 1) * .5, 1, (Math.sin(a + Math.PI * 4 / 3) + 1) * .1, THREE.SRGBColorSpace); }; m.add(o); return m;
}
/** поплавок (FishingHookRenderer): картинка 0.5 блока, всегда к камере */
async function bobberObj() { const m = new THREE.Group(), o = new THREE.Mesh(new THREE.PlaneGeometry(.5, .5), new THREE.MeshLambertMaterial({ map: await mc.texture('entity/fishing/fishing_hook'), alphaTest: .1 })); m.add(o); return m; }
const LINE = 16, line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array((LINE + 1) * 3), 3)), new THREE.LineBasicMaterial({ color: 0 })); line.frustumCulled = false; line.visible = false; scene.add(line);
/** леска от кончика удочки (from, координаты сцены) до поплавка: провисает — y · (t² + t) / 2; null — её нет */
export function fishLine(id: number | null, from?: THREE.Vector3) {
  const d = id === null ? null : drops.get(id); line.visible = !!(d && from); if (!d || !from) return;
  const p = line.geometry.attributes.position as THREE.BufferAttribute, o = d.o.position, v = from.clone().sub(o); v.y -= .25;
  for (let i = 0; i <= LINE; i++) { const t = i / LINE; p.setXYZ(i, o.x + v.x * t, o.y + v.y * (t * t + t) * .5 + .25, o.z + v.z * t); } p.needsUpdate = true;
}
/** брошенный трезубец (ThrownTridentRenderer): остриё (у модели — вниз, −y) вперёд по полёту */
async function tridentObj() { const m = new THREE.Group(), o = meshes(await mc.tridentTpl()); o.position.set(.5, .5, .5); const r = new THREE.Group(); r.rotation.z = -Math.PI / 2; r.add(o); m.add(r); return m; }
/** плевок ламы (LlamaSpitModel). ponytail: стоит к камере, а не по полёту — кубики со всех сторон похожи */
/** огненный шар дракона (DragonFireballRenderer): картинка 2×2 к камере, светится */
async function blazeObj() { const m = new THREE.Group(), o = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: await mc.texture('entity/enderdragon/dragon_fireball'), alphaTest: .1 })); o.position.y = .5; m.add(o); return m; }
async function spitObj() { const [{ json, skin }] = await mobSkin([{ m: 'llama_spit', t: 'llama/llama_spit' }]), m = new THREE.Group(), o = new THREE.Mesh(mobGeo(json.children[0].polys), skin[0]); o.scale.setScalar(1 / 16); m.add(o); return m; }
/** модель предмета, повёрнутая по display его модели (ItemTransform: сдвиг, поворот XYZ, размер); ground — на земле (ещё +¼ высоты, ItemEntityRenderer) */
// плоский предмет толщиной в 1 пиксель, как ItemModelGenerator: лицо и изнанка на всю картинку (z 7.5…8.5 из 16),
// по краю каждого непрозрачного пикселя, соседний с прозрачным (или край картинки), — боковая грань цветом этого пикселя
function extrude(t: THREE.DataTexture) {
  const { width: w, height: h, data } = t.image, px = data as unknown as Uint8Array, z = 1 / 32;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && px[((h - 1 - y) * w + x) * 4 + 3] > 0; // строки — снизу вверх
  const pos = [-.5, -.5, z, .5, -.5, z, .5, .5, z, -.5, .5, z, .5, -.5, -z, -.5, -.5, -z, -.5, .5, -z, .5, .5, -z], uv = [0, 0, 1, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 1, 1, 1],
    nrm = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], idx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
  const side = (ax: number, ay: number, bx: number, by: number, n: number[], u: number, v: number) => { // ребро a→b на картинке (доли), грань поперёк толщины
    const b = pos.length / 3; for (const [x, y, zz] of [[ax, ay, z], [bx, by, z], [bx, by, -z], [ax, ay, -z]]) { pos.push(x - .5, .5 - y, zz); uv.push(u, 1 - v); nrm.push(...n); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!solid(x, y)) continue; const u = (x + .5) / w, v = (y + .5) / h, x0 = x / w, x1 = (x + 1) / w, y0 = y / h, y1 = (y + 1) / h;
    if (!solid(x, y - 1)) side(x0, y0, x1, y0, [0, 1, 0], u, v); // верх
    if (!solid(x, y + 1)) side(x1, y1, x0, y1, [0, -1, 0], u, v); // низ
    if (!solid(x - 1, y)) side(x0, y1, x0, y0, [-1, 0, 0], u, v); // лево
    if (!solid(x + 1, y)) side(x1, y0, x1, y1, [1, 0, 0], u, v); // право
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx); return g;
}
/** переливание (enchanted_glint_item): поверх цвета предмета бежит узор. ponytail: только всегда переливающиеся — зачарованным вещам в руке нужны компоненты, сюда приходит одно название */
const foil = { glintT: { value: null as THREE.Texture | null }, glintO: { value: new THREE.Vector2() } };
function shine(m: THREE.MeshLambertMaterial) {
  if (!foil.glintT.value) { foil.glintT.value = new THREE.Texture(); (mc.texture('misc/enchanted_glint_item') as Promise<THREE.Texture>).then(t => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.minFilter = c.magFilter = THREE.LinearFilter; c.generateMipmaps = false; c.needsUpdate = true; foil.glintT.value = c; }).catch(mc.noteErr); }
  m.onBeforeCompile = (s, r) => { litPatch(s, r); Object.assign(s.uniforms, foil); s.fragmentShader = 'uniform sampler2D glintT; uniform vec2 glintO;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `vec2 gu = mat2(.985, .174, -.174, .985) * (vMapUv * vec2(.125, .25)) + glintO; vec3 gl = pow(texture2D(glintT, gu).rgb, vec3(1. / 2.2)) * .75; outgoingLight = pow(pow(outgoingLight, vec3(1. / 2.2)) + gl * gl, vec3(2.2)); // прибавляется, как в игре, к цвету экрана
#include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'foil'; return m;
}
frameHooks.push(now => { foil.glintO.value.set(-(now % 27500) / 27500, (now % 7500) / 7500); return false; });
/** образец — чтобы программа была готова заранее (warm.ts) */ export const foiled = (map: THREE.Texture) => shine(new THREE.MeshLambertMaterial({ map, alphaTest: .5, side: THREE.DoubleSide }));
/** плоские предметы: картинка, форма и материал — одни на все такие предметы (название, вид, ресурспак). Раньше каждый упавший рисовал и отправлял видеокарте свои: холст у iconSource всякий раз новый */
const flats = new Map<string, [THREE.BufferGeometry, THREE.Material]>();
function flatOf(k: string, cv: HTMLCanvasElement, foiled: boolean) { let f = flats.get(k); if (!f) { const t = mc.flatTexture(cv), m = new THREE.MeshLambertMaterial({ map: t, alphaTest: .5, side: THREE.DoubleSide }); flats.set(k, f = [extrude(t), foiled ? shine(m) : m]); if (flats.size > 400) flats.delete(flats.keys().next().value!); } return f; }
export async function dropObj(name: string, ctx: mc.ItemCtx = 'ground', now?: string) {
  const [s, gr]: any = await Promise.all([mc.iconSource(name, undefined, ctx, now), mc.itemDisplay(name, ctx, now)]), m = new THREE.Group(), un = await unGui(name, s);
  if (s.flat) m.add(new THREE.Mesh(...flatOf([mc.packId, ctx, name, now].join('|'), s.flat, SHINY.test(name))));
  else for (const L of s.layers!) { const o = meshes(L.tpl); o.matrixAutoUpdate = false; o.matrix.copy(L.slot ? un! : L.local); m.add(o); }
  const ro = gr.rotation || [0, 0, 0], sc = gr.scale || [1, 1, 1], tr = gr.translation || [0, 0, 0];
  const l = ctx.endsWith('lefthand') ? -1 : 1; // левая рука — зеркально (ItemTransform.apply)
  m.rotation.set(ro[0] * D, l * ro[1] * D, l * ro[2] * D, 'XYZ'); m.scale.set(sc[0], sc[1], sc[2]); m.position.set(l * tr[0] / 16, tr[1] / 16, tr[2] / 16);
  if (ctx === 'ground') { const b = new THREE.Box3().setFromObject(m); if (!b.isEmpty()) m.position.y += m.userData.lift = 1 / 16 - b.min.y; } // ItemEntityRenderer: низ модели — на 1/16 над точкой предмета (+ качание)
  return m;
}
/** ядро: предметы появились или сдвинулись (координаты игры: центр x, z; низ y) и пропали */
export function setDrops(set: [number, number, number, number, string, number, (number[] | 'thrown')?][], gone: number[]) {
  const now = performance.now();
  for (const [id, x, y, z, item, n, dir] of set) {
    const to = new THREE.Vector3(x - .5, y - .5, z - .5); let d = drops.get(id);
    if (!d) { const o = new THREE.Group(); o.position.copy(to); entGroup.add(o); d = { o, from: to.clone(), to, t: now, off: Math.random() * Math.PI * 2, item: '', n: 0 }; drops.set(id, d); }
    else { d.from.copy(d.o.position); d.to = to; d.t = now; d.n++; }
    d.dir = dir; d.big = item === 'minecraft:fire_charge' && n === 3 ? 1 : item === 'minecraft:shulker_bullet' || /wind_charge$/.test(item) && dir ? .3125 : 0; if ((item === 'minecraft:fire_charge' || /skull_shot/.test(item)) && dir) sparks.smoke?.(x, y + .5, z); if (item === 'minecraft:dragon_fireball') sparks.breath?.(x, y + .5, z, [0, 0, 0]); // след огненного шара
    if (Array.isArray(dir) && /_arrow/.test(item)) sparks.trail?.(/#c(\w+)/.exec(item)?.[1] ?? '', x, y, z); // след зелья и спектральной
    if (d.item !== item) { d.item = item; const dd = d; (/wind_charge$/.test(item) && dir ? windObj() : /skull_shot/.test(item) ? skullObj(item.endsWith('#blue')) : item === 'minecraft:shulker_bullet' ? bulletObj() : item === 'minecraft:evoker_fangs' ? fangsObj((dir as number[])[0]) : item === 'minecraft:dragon_fireball' ? blazeObj() : item === 'minecraft:llama_spit' ? spitObj() : item === 'minecraft:fishing_bobber' ? bobberObj() : item === 'minecraft:experience_orb' ? orbObj(n) : Array.isArray(dir) ? item === 'minecraft:trident' ? tridentObj() : arrowObj(/(spectral|tipped)_arrow/.exec(item)?.[1].replace(/^/, '_')) : dropObj(item.replace(/^minecraft:/, ''))).then(m => { if (drops.get(id) !== dd) return; dd.o.clear(); if (dir) m.position.y -= m.userData.lift ?? 0; /* летит — не приподнят (ThrownItemRenderer) */ const b = new THREE.Group(); b.add(m); dd.o.add(b); if (dir && item === 'minecraft:fire_charge') { const k = dd.big ? 1 : .3125; m.traverse(q => { const w = (q as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined; if (w?.map) (q as THREE.Mesh).material = new THREE.MeshBasicMaterial({ map: w.map, alphaTest: .5, side: THREE.DoubleSide }); }); /* светится сам */ dd.o.add(flame(k, k)); } else if (item.endsWith('#fire')) dd.o.add(flame(.5, .5)); }).catch(mc.noteErr); }
  }
  for (const id of gone) { const d = drops.get(id); if (d) { entGroup.remove(d.o); drops.delete(id); } }
}
// подобрал — предмет за 3 тика подлетает к середине игрока, всё быстрее (ItemPickupParticle; ItemPickupParticleGroup: доля пути — квадрат времени)
const taken = new Set<{ o: THREE.Object3D, from: THREE.Vector3, t: number }>();
/** середина игрока (между ногами и глазами) — ставит walk.ts */
export const takeTo: { f: (() => THREE.Vector3) | null } = { f: null };
export function takeDrop(id: number, all = false) { // all — забрал всю кучку: сама она больше не видна (ядро уберёт её чуть позже)
  const d = drops.get(id); if (!d || !takeTo.f || !d.o.children.length) return;
  const o = d.o.clone(); entGroup.add(o); taken.add({ o, from: d.o.position.clone(), t: performance.now() }); if (all) { d.taken = true; d.o.visible = false; }
}
/** шар гаста или пуля шалкера под лучом ближе max */
export function ballAt(r: THREE.Ray, max: number) { const b = new THREE.Box3(), p = new THREE.Vector3(); for (const [id, d] of drops) { if (!d.big) continue; const o = d.o.position, h = d.big / 2; b.min.set(o.x - h, o.y, o.z - h); b.max.set(o.x + h, o.y + d.big, o.z + h); if (b.containsPoint(r.origin) || r.intersectBox(b, p) && p.distanceTo(r.origin) <= max) return id; } return null; }
/** кадр: плавно между тиками, качание и вращение */
export function animDrops(now: number) {
  let hot = false, any = taken.size > 0;
  for (const d of drops.values()) { if (!d.o.visible) continue; any = true;
    const f = d.o.children[1]; if (f) { hot = true; f.visible = d.n >= 2; /* только вылетел — у самых глаз, огонь закрыл бы весь экран */ f.rotation.y = Math.atan2(cam.position.x - d.o.position.x, cam.position.z - d.o.position.z); } // огненный шар горит
    const k = Math.min(1, (now - d.t) / beat.ms); d.o.position.lerpVectors(d.from, d.to, k);
    const b = d.o.children[0]; if (!b) continue;
    const play = b.children[0]?.userData.play; if (play) { play((now - d.t) / 50); hot = true; continue; }
    if (d.dir === 'thrown') { // брошенный предмет (ThrownItemRenderer): к камере, не качается; первые 2 тика у самых глаз (ближе 3.5) не виден (ThrowableProjectile; поплавок и опыт — не он)
      b.position.set(0, 0, 0); b.quaternion.copy(cam.quaternion); b.visible = d.n >= 2 || /bobber|orb/.test(d.item) || d.o.position.distanceToSquared(cam.position) >= 12.25; if (d.item === 'minecraft:fire_charge') b.scale.setScalar(d.big ? 3 : .75); continue; }
    if (d.dir) { const [x, y, z] = d.dir; b.position.set(0, 0, 0); b.rotation.set(0, Math.atan2(-z, x), Math.atan2(y, Math.hypot(x, z)), 'YZX'); continue; } // стрела: по полёту
    const a = now / 50; b.position.y = Math.sin(a / 10 + d.off) * .1 + .1; b.rotation.y = a / 20 + d.off;
  }
  if (hot) flicker(now);
  for (const p of taken) { const k = (now - p.t) / 150; if (k >= 1 || !takeTo.f) { entGroup.remove(p.o); taken.delete(p); continue; } p.o.position.lerpVectors(p.from, takeTo.f(), k * k); }
  return any;
}
// лежащих предметов в мире сотни: крутили и считали их все, и под землёй, — на телефоне пятая часть работы страницы (запись 2026-12-26).
// Дальше 16 блоков предмет не видно и в игре (Entity.shouldRenderAtSqrDistance: размер ¼ × 64); то, что летит, — всегда
crowd.push((k, shown) => { const p = cam.position; for (const d of drops.values()) d.o.visible = !d.taken && (!!d.dir || !(k && d.to.distanceToSquared(p) > (k / 4) ** 2) && shown(d.to.x + .5, d.to.y + .5, d.to.z + .5, .5, .5)); });
frameHooks.push(Object.assign(animDrops, { tag: 'предметы на земле' }));
