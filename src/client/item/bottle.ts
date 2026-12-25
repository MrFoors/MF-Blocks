// Бутылка (BottleItem): дыхание дракона из облака, мёд из улья, вода из источника или залитого водой блока. Котёл — core/world/touch.ts
import { sendBreath } from '../../editor/edit.ts';
import { mistNear } from '../../render/particles.ts';
import { sound } from '../sound.ts';
import { spend } from '../inv.ts';
import { water } from './bucket.ts';
import { take } from './hive.ts';
import { me, type Item } from './item.ts';

const breath = () => { const w = me.w, at = w && [w.x + .5, w.y + .5, w.z + .5]; if (!at || !mistNear(at[0], at[1], at[2])) return false; sendBreath(at); sound('item.bottle.fill_dragonbreath'); spend('dragon_breath'); return true; };
export const bottle: Item = {
  block: take, place: h => { take(h); },
  use: h => { if (breath()) return true; if (!water(h)) return false; sound('item.bottle.fill'); spend('potion', 1, { 'minecraft:potion_contents': { potion: 'minecraft:water' } }); return true; },
};
