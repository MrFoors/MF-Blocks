// Ведро (BucketItem): набрать источник воды или лавы, рыхлый снег, воду из залитого блока; ведро воды — залить сам блок (плиту, ступеньку…)
import { dip } from '../../core/player/dip.ts';
import { FLAG, info } from '../../core/world/game.ts';
import { K, P, edit, sendBucket, sendEgg, world } from '../../editor/edit.ts';
import { ray } from '../input.ts';
import { own, pinv, spend } from '../inv.ts';
import { sound } from '../sound.ts';
import { st } from '../state.ts';
import { held, usedUp, type Hit, type Item } from './item.ts';

/** источник воды или лавы */
export const SOURCE = /^minecraft:(water|lava)\[level=0\]$/;
const full = (s: string) => /waterlogged=true/.test(s) || s === 'minecraft:powder_snow', REACH = 5;
/** по лучу — первый источник или блок (ClipContext.Fluid.SOURCE_ONLY): текущая вода луч не останавливает */
function find(h: Hit | null) {
  const o = ray.ray.origin, d = ray.ray.direction, end = Math.min(h?.dist ?? REACH, REACH);
  for (let t = 0; t <= end; t += .05) { const k = `${Math.round(o.x + d.x * t)},${Math.round(o.y + d.y * t)},${Math.round(o.z + d.z * t)}`; if (SOURCE.test(world.get(k) ?? '')) return k; }
  return h?.key && full(world.get(h.key) ?? '') ? h.key : null;
}
/** вода под взглядом (источник или залитый блок), не дальше блока */
export const water = (h: Hit | null) => { const o = ray.ray.origin, d = ray.ray.direction, c = dip((x, y, z) => world.at(x, y, z), [o.x + .5, o.y + .5, o.z + .5], [d.x, d.y, d.z], Math.min((h?.dist ?? REACH) + .02, REACH)); return c && K(c[0], c[1], c[2]); };
export const bucket: Item = {
  use: h => { const k = find(h); if (!k) return; const s = world.get(k) ?? '', of = s.startsWith('minecraft:lava') ? 'lava' : s === 'minecraft:powder_snow' ? 'powder_snow' : 'water'; sendBucket(k, false); sound('item.bucket.fill' + (of === 'water' ? '' : '_' + of)); spend(of + '_bucket'); },
  wet: true, place: h => { const s = h.key ? world.get(h.key) ?? '' : ''; if (h.key && (SOURCE.test(s) || full(s))) sendBucket(h.key, false); },
};
export const waterBucket: Item = { use: (h, s) => { if (!h?.key || !s || !/waterlogged=false/.test(s)) return false; sendBucket(h.key, true); sound('item.bucket.empty'); spend('bucket'); } };

// ─── рыба в ведре (MobBucketItem, Bucketable): размер лосося и окрас тропической — в компонентах предмета, как в игре ───
const PARTS: Record<string, string[]> = { salmon: ['minecraft:salmon/size'], tropical_fish: ['minecraft:tropical_fish/pattern', 'minecraft:tropical_fish/base_color', 'minecraft:tropical_fish/pattern_color'], axolotl: ['minecraft:axolotl/variant'] };
/** поймал рыбу ведром воды */
export const caught = (type: string, skin: string, age = 0, hp?: number) => {
  const v = skin.split(':'), p = PARTS[type], c: Record<string, unknown> = p && v.length === p.length && v[0] ? Object.fromEntries(p.map((k, i) => [k, v[i]])) : {};
  if (type === 'sulfur_cube' && skin) c['minecraft:sulfur_cube_content'] = { id: skin, count: 1 };
  if (age || hp) c['minecraft:bucket_entity_data'] = { ...hp ? { Health: hp } : {}, ...age ? { Age: age } : {} }; /* ponytail: сколько аксолотль ещё сыт (HuntingCooldown), забывается */ spend(type + '_bucket', 1, Object.keys(c).length ? c : undefined);
};
/** серный куб в ведре: воды нет; что проглотил — sulfur_cube_content */
export const cubeBucket: Item = {
  place: h => {
    const s = h.key ? world.get(h.key) ?? '' : '', at = h.key ? P(h.key) : [h.pos.x, h.pos.y, h.pos.z], c = !h.key || s && (info(s)?.flags ?? 0) & FLAG.replaceable ? at : at.map((v, i) => v + Math.round(h.normal[i])), k = K(c[0], c[1], c[2]), there = world.get(k); if (c[1] < 0 || there && !((info(there)?.flags ?? 0) & FLAG.replaceable)) return;
    const comp = own.survival ? pinv.items[st.slot]?.components as Record<string, any> | undefined : undefined, data = comp?.['minecraft:bucket_entity_data']; sendEgg('sulfur_cube', k, [0, 1, 0], comp?.['minecraft:sulfur_cube_content']?.id, data?.Age, data?.Health); sound('item.bucket.empty_sulfur_cube'); usedUp();
  },
};
export const fishBucket: Item = {
  place: h => {
    const type = held().replace(/_bucket$/, ''), s = h.key ? world.get(h.key) ?? '' : '', at = h.key ? P(h.key) : [h.pos.x, h.pos.y, h.pos.z], soak = /waterlogged=false/.test(s);
    const c = soak || s && (info(s)?.flags ?? 0) & FLAG.replaceable ? at : h.key ? at.map((v, i) => v + Math.round(h.normal[i])) : at, k = K(c[0], c[1], c[2]), there = world.get(k); if (c[1] < world.min || !soak && there && !((info(there)?.flags ?? 0) & FLAG.replaceable)) return;
    if (soak) sendBucket(k, true); else edit([[k, 'minecraft:water[level=0]']]);
    const comp = own.survival ? pinv.items[st.slot]?.components as Record<string, any> | undefined : undefined, data = comp?.['minecraft:bucket_entity_data'], skin = PARTS[type]?.map(q => comp?.[q]).filter(Boolean).join(':'); sendEgg(type, k, [0, 1, 0], skin || undefined, data?.Age, data?.Health); sound('item.bucket.empty_' + (/^(axolotl|tadpole)$/.test(type) ? type : 'fish')); usedUp();
  },
};
