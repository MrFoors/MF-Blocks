// Трещины на ломаемом блоке (Э8): текстуры игры block/destroy_stage_0…9 поверх контура блока (getShape), смешивание как у игры
// (RenderType crumbling: цвет экрана × цвет трещины × 2 — светлые места не меняются, тёмные темнеют). Одна стадия на одну клетку
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { info } from '../core/world/game.ts';
import { scene } from './scene.ts';

const mats: (THREE.MeshBasicMaterial | null)[] = Array(10).fill(null);
function mat(i: number) {
  let m = mats[i]; if (m) return m;
  // alphaTest .1 — как rendertype_crumbling.fsh (color.a < 0.1 → discard): фон текстур трещин белый с прозрачностью 1/255, без отбрасывания
  // он удваивал яркость блока (блок белел). Пока текстура не пришла — не видно (без неё материал белый)
  m = mats[i] = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: .1, visible: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendEquation: THREE.AddEquation });
  (mc.texture(`block/destroy_stage_${i}`) as Promise<any>).then(t => { const c = t.clone(); c.magFilter = c.minFilter = THREE.NearestFilter; c.needsUpdate = true; m!.map = c; m!.visible = true; m!.needsUpdate = true; });
  return m;
}
const grp = new THREE.Group(); grp.renderOrder = 3; let key = '', stage = -1;
/** показать трещины стадии 0…9 на блоке state в клетке x,y,z (координаты редактора — как у блоков); stage < 0 — убрать */
export function setCrack(x: number, y: number, z: number, state: string | undefined, st: number) {
  const k = st < 0 || !state ? '' : `${x},${y},${z},${state}`;
  if (k === key && st === stage) return; 
  if (k !== key) { grp.clear(); key = k; if (k) { const boxes = info(state!)?.outline?.length ? info(state!)!.outline : [[-.5, -.5, -.5, .5, .5, .5]];
    for (const b of boxes) { const m = new THREE.Mesh(new THREE.BoxGeometry(b[3] - b[0] + .002, b[4] - b[1] + .002, b[5] - b[2] + .002)); m.position.set(x + (b[0] + b[3]) / 2, y + (b[1] + b[4]) / 2, z + (b[2] + b[5]) / 2); grp.add(m); } } }
  stage = st; if (!k) { if (grp.parent) scene.remove(grp); return; }
  for (let i = 0; i < 10; i++) mat(i); // все стадии грузятся сразу — следующая стадия не ждёт свою текстуру
  for (const c of grp.children) (c as THREE.Mesh).material = mat(st);
  if (!grp.parent) scene.add(grp);
}
