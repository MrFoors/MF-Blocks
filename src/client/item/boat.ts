// Лодка и плот (BoatItem): спускаются туда, куда смотришь, — на воду или на блок; в тесноте — нет (решает ядро, core/entity/vehicle/boat.ts)
import { surface } from '../../core/entity/vehicle/boat.ts';
import { sendLaunch, world } from '../../editor/edit.ts';
import { cam } from '../../render/scene.ts';
import { ray } from '../input.ts';
import { held, me, type Hit, type Item } from './item.ts';

type P = { x: number, y: number, z: number };
const send = (p: number[]) => { const d = cam.getWorldDirection(cam.position.clone()); sendLaunch(p, me.w?.yaw ?? Math.atan2(-d.x, d.z) * 180 / Math.PI, held()); };
export const boat: Item = {
  use: h => {
    const { origin: o, direction: d } = ray.ray, far = h?.dist ?? 4.5, w = surface((x, y, z) => world.at(x, y, z), [o.x + .5, o.y + .5, o.z + .5], [d.x, d.y, d.z], far);
    if (w) send(w); else if (h) send([o.x + d.x * h.dist + .5, o.y + d.y * h.dist + .5, o.z + d.z * h.dist + .5]); return true;
  },
  wet: true, once: true, place: (h: Hit & { point?: P }) => { if (h.point) send([h.point.x + .5, h.point.y + .5, h.point.z + .5]); },
};
