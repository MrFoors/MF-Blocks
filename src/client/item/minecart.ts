// Вагонетки (MinecartItem.useOn): только на рельс, как блок не ставятся
import { sendCart, world } from '../../editor/edit.ts';
import { spend } from '../inv.ts';
import { held, type Hit, type Item } from './item.ts';

const put = (h: Hit | null) => { if (!h?.key || !/^minecraft:[a-z_]*rail\[/.test(world.get(h.key) ?? '')) return false; sendCart(h.key, held()); return true; };
export const minecart: Item = { use: h => { if (put(h)) spend(); }, place: put };
