import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { scene } from './scene.ts';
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
// предмет в рамке — как ItemFrameRenderer в игре: в 1/16 от стены (у задника рамки), поворот rot × 45° по часовой,
// уменьшен вдвое и ещё по display.fixed модели (блок — до четверти блока, плоский предмет — полблока, развёрнут к зрителю)
async function itemObj(name: string, rot: number, r: { x?: number, y?: number }) {
  const [s, fx]: any = await Promise.all([mc.iconSource(name), mc.itemFixed(name)]), m = new THREE.Group();
  if (s.flat) {
    const t = new THREE.CanvasTexture(s.flat); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
    m.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: .5, side: THREE.DoubleSide })));
  } else for (const L of s.layers!) { const o = meshes(L.tpl); if (!L.slot) { o.matrixAutoUpdate = false; o.matrix.copy(L.local); } else o.scale.setScalar(1.6); m.add(o); } // в рамке — своя «fixed»; нарисованное игрой для слота — как есть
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
