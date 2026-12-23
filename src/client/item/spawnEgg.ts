// Яйцо призыва (SpawnEggItem.useOn); по полу сцены (блока нет) — моб встаёт на него
import { MOBS } from '../../core/entity/kinds.ts';
import { K, sendEgg } from '../../editor/edit.ts';
import { toast } from '../../editor/tools.ts';
import { t } from '../text.ts';
import { held, usedUp, type Item } from './item.ts';

export const spawnEgg: Item = {
  place: h => { const m = held().replace(/_spawn_egg$/, ''); if (!MOBS[m]) return void toast(t('noMob')); sendEgg(m, h.key ?? K(h.pos.x, h.pos.y, h.pos.z), h.normal); usedUp(); },
};
