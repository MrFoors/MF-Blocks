// Карта (EmptyMapItem, MapItem): пустая по нажатию становится картой места, где стоишь; заполненная рисуется, пока она в руке (в любой); нажал по флагу — метка на карте
import { fresh } from '../../core/world/charts.ts';
import { OFFHAND } from '../../core/player/inventory.ts';
import { sendChartFlag } from '../../editor/edit.ts';
import { ID, add, hands, holder, idOf, tidy } from '../charts.ts';
import { give, own, pinv, toBar, usedNow } from '../inv.ts';
import { sound } from '../sound.ts';
import { me, type Item } from './item.ts';

export const emptyMap: Item = {
  once: true, place: () => { }, // в редакторе — ничего: карте нужен игрок
  use: () => { const w = me.w; if (!w) return false; usedNow(); const it = { id: 'minecraft:filled_map', count: 1, components: { [ID]: add(fresh(Math.floor(w.x + .5), Math.floor(w.z + .5))) } }; sound('ui.cartography_table.take_result');
    if (own.survival) pinv.shrink(pinv.selected, 1); if (!pinv.items[pinv.selected]) { pinv.items[pinv.selected] = it; toBar(); } else give(it); return true; },
};
export const map: Item = {
  once: true, place: () => { }, // use нет: сначала — рамка под взглядом
  block: (h, s) => { const id = idOf(pinv.items[pinv.selected]); if (id === null || !h.key || !/_banner\b/.test(s)) return false; sendChartFlag(id, h.key); return true; },
  tick: () => { const w = me.w; if (!w) return; if (tidy()) toBar(); holder.at = { x: w.x + .5, z: w.z + .5, yaw: w.yaw }; hands(w.life?.dead ? [] : [idOf(pinv.items[pinv.selected]), idOf(pinv.items[OFFHAND])]); },
  leave: () => { holder.at = null; hands([]); },
};
