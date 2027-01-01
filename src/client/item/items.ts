// Какой предмет что умеет: новый предмет — новый файл и строчка здесь (сверху — важнее)
import { FOOD, GEAR } from '../../core/world/gen/items.ts';
import type { Use } from '../../render/player.ts';
import { held, offHeld, type Item } from './item.ts';
import { armor } from './armor.ts';
import { boneMeal } from './boneMeal.ts';
import { bottle } from './bottle.ts';
import { bow } from './bow.ts';
import { bucket, cubeBucket, fishBucket, waterBucket } from './bucket.ts';
import { crossbow } from './crossbow.ts';
import { cushion } from './cushion.ts';
import { endCrystal } from './endCrystal.ts';
import { fishingRod } from './fishingRod.ts';
import { food } from './food.ts';
import { armorStand } from './armorStand.ts';
import { boat } from './boat.ts';
import { book } from './book.ts';
import { brush } from './brush.ts';
import { elytra } from './elytra.ts';
import { firework } from './firework.ts';
import { compass } from './compass.ts';
import { bundle } from './bundle.ts';
import { emptyMap, map } from './map.ts';
import { goatHorn } from './goatHorn.ts';
import { honeycomb } from './honeycomb.ts';
import { fireCharge, flint } from './igniter.ts';
import { onStick } from './onStick.ts';
import { minecart } from './minecart.ts';
import { flask, potion } from './potion.ts';
import { shears } from './shears.ts';
import { shield } from './shield.ts';
import { spawnEgg } from './spawnEgg.ts';
import { spear } from './spear.ts';
import { spyglass } from './spyglass.ts';
import { pearl, throwable, wind } from './throwable.ts';
import { enderEye } from './enderEye.ts';
import { tool } from './tool.ts';
import { trident } from './trident.ts';
import { waterPlant } from './waterPlant.ts';

const ONE: Record<string, Item> = {
  warped_fungus_on_a_stick: onStick, carrot_on_a_stick: onStick,  bow, crossbow, trident, shield, bucket, fishing_rod: fishingRod, water_bucket: waterBucket, flint_and_steel: flint, fire_charge: fireCharge, bone_meal: boneMeal,
  potion, splash_potion: flask, lingering_potion: flask, shears, glass_bottle: bottle, honeycomb, spyglass, goat_horn: goatHorn, lily_pad: waterPlant, frogspawn: waterPlant,
  ender_eye: enderEye, map: emptyMap, compass, armor_stand: armorStand, firework_rocket: firework, brush, writable_book: book, written_book: book, end_crystal: endCrystal, ender_pearl: pearl, snowball: throwable, egg: throwable, blue_egg: throwable, brown_egg: throwable, experience_bottle: throwable, wind_charge: wind,
};
const MANY: [(n: string) => boolean, Item][] = [
  [n => n.endsWith('_map'), map],
  [n => /_(boat|raft)$/.test(n), boat], [n => /(^|_)bundle$/.test(n), bundle], [n => n === 'sulfur_cube_bucket', cubeBucket], [n => /^(cod|salmon|tropical_fish|pufferfish|axolotl|tadpole)_bucket$/.test(n), fishBucket],  [n => n.endsWith('_cushion'), cushion], [n => n.endsWith('_spear'), spear], [n => n.endsWith('minecart'), minecart], [n => n.endsWith('_spawn_egg'), spawnEgg], [n => /_(hoe|shovel|axe)$/.test(n), tool], [n => n in FOOD, food], [n => !!GEAR[n]?.w, armor],
];
const NONE: Item = {}, known = new Map<string, Item>();
export function itemOf(n: string | null): Item { if (!n) return NONE; let i = known.get(n); if (!i) known.set(n, i = ONE[n] ?? MANY.find(([is]) => is(n))?.[1] ?? NONE); return i; }
export const inHand = () => itemOf(held()), inOff = () => itemOf(offHeld()?.replace(/#\*.*/, '') ?? null); // щит с узором — тоже щит

// у каждого своё состояние (натянут, заброшен, закрыт) — спрашиваем всех, кто что-то помнит; порядок — кто важнее
const BUSY = [shield, spyglass, goatHorn, bundle, brush, food, trident, spear, fishingRod, bow, crossbow], ALL = [...BUSY, armor, elytra, compass, map];
/** чем занята рука */
export function using(): Use { for (const i of BUSY) { const u = i.using!(); if (u) return u; } return null; }
export const releaseAll = () => { for (const i of BUSY) i.release?.(); }, cancelAll = () => { for (const i of BUSY) i.cancel?.(); };
export const tickAll = (u: Use) => { for (const i of ALL) i.tick?.(u); }, leaveAll = () => { for (const i of ALL) i.leave?.(); };
