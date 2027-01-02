// Ножницы и бутылка по полному улью (BeehiveBlock.useItemOn): соты или мёд. Пчёлами и злостью занимается ядро
import { sendHoney, world } from '../../editor/edit.ts';
import { spend, usedNow, wear } from '../inv.ts';
import { held, type Hit } from './item.ts';

export const take = (h: Hit) => { const s = h.key && world.get(h.key); if (!s || !/^minecraft:(beehive|bee_nest)\[.*honey_level=5/.test(s)) return false; sendHoney(h.key!, held()); if (held() === 'shears') { usedNow(); wear(); } else spend('honey_bottle'); return true; };
