// Ведро (BucketItem): набрать источник воды или лавы, рыхлый снег, воду из залитого блока; ведро воды — залить сам блок (плиту, ступеньку…)
import { sendBucket, world } from '../../editor/edit.ts';
import { ray } from '../input.ts';
import { spend } from '../inv.ts';
import { sound } from '../sound.ts';
import type { Hit, Item } from './item.ts';

const SOURCE = /^minecraft:(water|lava)\[level=0\]$/, full = (s: string) => /waterlogged=true/.test(s) || s === 'minecraft:powder_snow', REACH = 5;
/** по лучу — первый источник или блок (ClipContext.Fluid.SOURCE_ONLY): текущая вода луч не останавливает */
function find(h: Hit | null) {
  const o = ray.ray.origin, d = ray.ray.direction, end = Math.min(h?.dist ?? REACH, REACH);
  for (let t = 0; t <= end; t += .05) { const k = `${Math.round(o.x + d.x * t)},${Math.round(o.y + d.y * t)},${Math.round(o.z + d.z * t)}`; if (SOURCE.test(world.get(k) ?? '')) return k; }
  return h?.key && full(world.get(h.key) ?? '') ? h.key : null;
}
export const bucket: Item = {
  use: h => { const k = find(h); if (!k) return; const s = world.get(k) ?? '', of = s.startsWith('minecraft:lava') ? 'lava' : s === 'minecraft:powder_snow' ? 'powder_snow' : 'water'; sendBucket(k, false); sound('item.bucket.fill' + (of === 'water' ? '' : '_' + of)); spend(of + '_bucket'); },
  wet: true, place: h => { const s = h.key ? world.get(h.key) ?? '' : ''; if (h.key && (SOURCE.test(s) || full(s))) sendBucket(h.key, false); },
};
export const waterBucket: Item = { use: (h, s) => { if (!h?.key || !s || !/waterlogged=false/.test(s)) return false; sendBucket(h.key, true); sound('item.bucket.empty'); spend('bucket'); } };
