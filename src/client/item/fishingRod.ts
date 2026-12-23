// Удочка (FishingRodItem): ПКМ — забросить, ещё раз — подмотать; убрал из рук — поплавок пропал. Поплавок и улов — в ядре
import * as THREE from 'three';
import { coreHooks, sendRod } from '../../editor/edit.ts';
import { fishLine } from '../../render/ents.ts';
import { cam } from '../../render/scene.ts';
import { wear } from '../inv.ts';
import { sound } from '../sound.ts';
import { aimed, held, me, type Item } from './item.ts';

let hook: number | null = null, sent = false; // поплавок; ждём ответ ядра
function rod(off = false) {
  const w = me.w; if (sent && !off || !w) return; sent = true;
  if (!off) sound('entity.fishing_bobber.' + (hook !== null ? 'retrieve' : 'throw'), hook !== null ? 1 : .5, .4 / (Math.random() * .4 + .8)); sendRod({ ...aimed(w), off });
}
const putAway = () => { if (hook !== null) rod(true); hook = null; };
coreHooks.hook = (id, n) => { hook = id; sent = false; if (n && held() === 'fishing_rod') wear(n); };
/** откуда тянется леска (getPlayerHandPos): от первого лица — кончик удочки (точка экрана при 16:9, ниже — в осях камеры), со стороны — у правой руки */
function tip() {
  if (!me.view) return cam.localToWorld(new THREE.Vector3(.448, -.048, -.686)); const w = me.w!, v = w.view(me.at()), b = w.yaw * Math.PI / 180, s = Math.sin(b), c = Math.cos(b); // ponytail: по взгляду, а не по телу
  return new THREE.Vector3(v.x - c * .35 - s * .8, v.y - .45 - (w.sneaking ? .1875 : 0), v.z - s * .35 + c * .8);
}
/** каждый кадр, когда камера встала на место */
export function drawLine() { if (hook !== null) cam.updateMatrixWorld(); fishLine(hook, hook === null ? undefined : tip()); }
export const fishingRod: Item = {
  once: true, use: () => rod(), tick: () => { if (held() !== 'fishing_rod') putAway(); }, leave: () => { putAway(); fishLine(null); },
  using: () => hook !== null && held() === 'fishing_rod' ? { kind: 'cast' } : null,
};
