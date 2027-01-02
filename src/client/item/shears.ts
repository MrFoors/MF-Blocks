// Ножницы (ShearsItem): соты из улья, лицо на тыкве (PumpkinBlock.useItemOn), верхушка лозы и ламинарии больше не растёт
import * as mc from '../../core/assets/mc.ts';
import { sendCarve, world } from '../../editor/edit.ts';
import { cam } from '../../render/scene.ts';
import { usedNow, wear } from '../inv.ts';
import { take } from './hive.ts';
import { me, type Hit, type Item } from './item.ts';
import { turn } from './tool.ts';

function carve(h: Hit) {
  if (!h.key || world.get(h.key) !== 'minecraft:pumpkin') return false; let f = h.normal;
  if (f[1]) { const d = cam.getWorldDirection(h.pos.clone()); f = Math.abs(d.x) > Math.abs(d.z) ? [-Math.sign(d.x), 0, 0] : [0, 0, -Math.sign(d.z) || -1]; } // сверху или снизу — лицом к игроку
  sendCarve(h.key, f); usedNow(); wear(); return true;
}
const cut = (h: Hit) => take(h) || carve(h);
export const shears: Item = { block: cut, place: h => { if (me.w || !cut(h)) if (turn(h)) { usedNow(); wear(); } } }; // присел — сразу предмет, мимо улья и тыквы
