// Огниво и огненный шар (FlintAndSteelItem, FireChargeItem): поджечь TNT, костёр, свечу — или огонь на блок
import { sendIgnite, world } from '../../editor/edit.ts';
import { spend, usedNow, wear } from '../inv.ts';
import { sound, tri } from '../sound.ts';
import type { Item } from './item.ts';

/** ponytail: изнашивается и когда зажечь не вышло — решает ядро, ответа не ждём */
export const flint: Item = igniter(() => { sound('item.flintandsteel.use', 1, Math.random() * .4 + .8); usedNow(); wear(); });
export const fireCharge: Item = igniter(() => { sound('item.firecharge.use', 1, 1 + tri() * .2); spend(); });
function igniter(lit: () => void): Item {
  return {
    block: (h, s) => { if (!/^minecraft:tnt\[/.test(s)) return false; sendIgnite(h.key!, h.normal, true); lit(); return true; }, // TntBlock.useItemOn
    use: h => { if (h?.key) { sendIgnite(h.key, h.normal, false); lit(); } },
    place: h => { if (h.key) sendIgnite(h.key, h.normal, /^minecraft:tnt\b/.test(world.get(h.key) ?? '')); },
  };
}
