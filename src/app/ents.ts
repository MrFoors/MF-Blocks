import * as THREE from 'three';
import * as mc from '../engine/mc.ts';
import { scene } from './scene.ts';
import { ROT, DIR, type Ent, type Variant } from '../engine/entities.ts';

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
const meshes = (tpl: any) => { const g = new THREE.Group(); for (const p of tpl.parts) { const t = (p.mat as any).map; if (t && !sent.has(t)) { t.needsUpdate = true; sent.add(t); } g.add(new THREE.Mesh(p.geo, p.mat)); } return g; };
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
      o.add(meshes(await mc.modelTpl('block/' + e.type, r)));
      if (e.item) o.add(await itemObj(e.item, e.rot || 0, r));
    }
  } catch (err) { mc.noteErr(err); }
  if (gen !== g0 || objs.get(id) !== o) entGroup.remove(o); // пока грузилось — сущность уже поменяли
}
// предмет в рамке: плоская картинка предмета (или маленькая модель блока), у самой рамки, повёрнут на rot × 45°
async function itemObj(name: string, rot: number, r: { x?: number, y?: number }) {
  const s: any = await mc.iconSource(name), g = new THREE.Group();
  if (s.flat) {
    const t = new THREE.CanvasTexture(s.flat); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(.5, .5).rotateY(Math.PI), new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: .5, side: THREE.DoubleSide })));
  } else { const m = meshes(s.tpl); m.scale.setScalar(.5); m.rotation.y = Math.PI; g.add(m); }
  const z = s.flat ? 15 / 16 - .5 - .02 : 15 / 16 - .5 - .25; // плоский — у задника, блок — половинкой выступает
  const inner = new THREE.Group(); inner.add(g); g.rotation.z = -rot * Math.PI / 4; g.position.z = z;
  const out = new THREE.Group(); out.add(inner); out.matrixAutoUpdate = false; out.matrix.copy(turn(r)); return out;
}
// сущность под пальцем: ближайшая модель на луче (без попадания — null)
export function entAt(ray: THREE.Raycaster) {
  const h = ray.intersectObject(entGroup, true)[0]; if (!h) return null;
  let o: THREE.Object3D | null = h.object; while (o && o.userData.id == null) o = o.parent;
  const e = o && ents.get(o.userData.id); return e ? { e, dist: h.distance } : null;
}
export { DIR };
