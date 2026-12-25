// Стойка для брони (ArmorStandItem): ставится в клетку рядом с гранью (не снизу), лицом к игроку. Место проверяет ядро; броню вешают и снимают в walk.ts
import { sendStand } from '../../editor/edit.ts';
import { cam } from '../../render/scene.ts';
import { spot } from '../input.ts';
import { me, type Item } from './item.ts';

export const armorStand: Item = { place: h => { if (h.normal[1] === -1) return; const p = spot(h, 'minecraft:stone'), d = cam.getWorldDirection(h.pos.clone()); sendStand([p.x + .5, p.y, p.z + .5], me.w?.yaw ?? Math.atan2(-d.x, d.z) * 180 / Math.PI); } };
