// Яйцо призыва (SpawnEggItem): по блоку — рядом с ним, по воде — в неё; по полу сцены (блока нет) — моб встаёт на него
import { MOBS } from '../../core/entity/kinds.ts';
import { K, sendEgg, world } from '../../editor/edit.ts';
import { toast } from '../../editor/tools.ts';
import { t } from '../text.ts';
import { ray } from '../input.ts';
import { SOURCE } from './bucket.ts';
import { held, usedUp, type Item } from './item.ts';

function hatch(k: string, d: number[]) { const m = held().replace(/_spawn_egg$/, ''); if (!MOBS[m]) return void toast(t('noMob')); sendEgg(m, k, d); usedUp(); }
/** «Прогулка»: блок не достать — первая клетка воды или лавы на пути (источник). Сам в воде — в 3 блоках впереди: в игре моб появляется прямо в тебе (просил пользователь 2026-12-24: в любом месте воды) */
function pool() {
  const o = ray.ray.origin, d = ray.ray.direction; let in3 = '';
  for (let q = 0; q <= 5; q += .05) { const k = K(Math.round(o.x + d.x * q), Math.round(o.y + d.y * q), Math.round(o.z + d.z * q)), wet = SOURCE.test(world.get(k) ?? ''); if (!q) in3 = wet ? k : ''; if (!in3) { if (wet) return k; } else if (!wet || q > 3) return in3; else in3 = k; }
  return in3;
}
export const spawnEgg: Item = {
  use: h => { if (h) return false; const k = pool(); if (!k) return false; hatch(k, [0, 1, 0]); },
  wet: 'source', place: h => hatch(h.key ?? K(h.pos.x, h.pos.y, h.pos.z), h.normal),
};
