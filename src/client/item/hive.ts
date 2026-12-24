// Ножницы и бутылка по полному улью (BeehiveBlock.useItemOn): соты или мёд. Пчёлами и злостью занимается ядро
import { sendHoney, world } from '../../editor/edit.ts';
import { spend, wear } from '../inv.ts';
import { held, type Hit, type Item } from './item.ts';

const take = (h: Hit) => { const s = h.key && world.get(h.key); if (!s || !/^minecraft:(beehive|bee_nest)\[.*honey_level=5/.test(s)) return false; sendHoney(h.key!, held()); if (held() === 'shears') wear(); else spend('honey_bottle'); return true; };
export const honey: Item = { block: take, place: h => { take(h); } };
