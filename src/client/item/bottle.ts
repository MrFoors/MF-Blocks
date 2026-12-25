// Бутылка (BottleItem): мёд из улья, вода из источника или залитого водой блока. ponytail: котёл — вместе с core/world/touch.ts, дыхание дракона — с зельями
import { sound } from '../sound.ts';
import { spend } from '../inv.ts';
import { water } from './bucket.ts';
import { take } from './hive.ts';
import type { Item } from './item.ts';

export const bottle: Item = {
  block: take, place: h => { take(h); },
  use: h => { if (!water(h)) return false; sound('item.bottle.fill'); spend('potion', 1, { 'minecraft:potion_contents': { potion: 'minecraft:water' } }); return true; },
};
