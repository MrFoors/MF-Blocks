// Подушка (CushionItem): кладётся на верх блока, куда нажал; можно ли — решает ядро. ponytail: в воронку, компостер и котёл — по контуру, а не по форме столкновения
import { cam } from '../../render/scene.ts';
import { sendCushion } from '../../editor/edit.ts';
import { held, me, type Hit, type Item } from './item.ts';

export const cushion: Item = {
  place: (h: Hit & { point?: { y: number } }) => {
    if (h.normal[1] !== 1) return; const d = cam.getWorldDirection(h.pos.clone());
    sendCushion([h.pos.x + .5, h.key ? (h.point?.y ?? h.pos.y + .5) + .5 : 0, h.pos.z + .5], me.w?.yaw ?? Math.atan2(-d.x, d.z) * 180 / Math.PI, held().replace(/_cushion$/, ''));
  },
};
