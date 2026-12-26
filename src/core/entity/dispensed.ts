// Что раздатчик делает с мобом перед собой (LivingEntity.canEquipWithDispenser, EquipmentDispenseItemBehavior, ShearsDispenseItemBehavior…): надевает броню и седло, вешает сундук, стрижёт
// ponytail: щит во вторую руку мобу и стойке не даёт — у них её нет; волчью броню раздатчик в игре не надевает
import { equipSlot } from '../player/inventory.ts';
import { ARMOR, worn } from './animal/horse.ts';
import { snip } from './leash.ts';
import type { Mob } from './mob.ts';
import type { Mobs } from './mobs.ts';

type It = { id: string, count: number, components?: unknown };
const HORSE = /^(horse|donkey|mule|(skeleton|zombie)_horse|camel(_husk)?)$/, SEA = /^(zombie_)?nautilus$/, HOG = /^(pig|strider)$/, LLAMA = /^(trader_)?llama$/, CHESTED = /^(donkey|mule|(trader_)?llama)$/;
/** берут вещи всегда (canPickUpLoot); зомби и скелеты — кому повезло (picks) */
const TAKES = /^(villager|piglin|piglin_brute|pillager)$/, WOOL = /^(sheep|mooshroom|snow_golem|bogged|copper_golem|sulfur_cube)$/;
const tamed = (e: Mob) => !!e.tame || e.type.startsWith('camel');

/** надеть it на первого, кому подходит; false — некому */
export function dressed(w: Mobs, list: Mob[], it: It): boolean {
  const id = it.id.replace('minecraft:', ''), slot = equipSlot(it.id) - 36, kit = /^(\w+)_(horse_armor|nautilus_armor|carpet|harness)$/.exec(id);
  for (const e of list) {
    if (e.hp <= 0 || e.removed) continue; const b = w.brain(e), grown = e.age >= 0, say = (ev: string, vol = 1) => { w.env.sound(e, ev, vol, 1); b.rnd.long(); };
    if (slot >= 0 && slot < 4) {
      if (e.type !== 'armor_stand' && !e.picks && !TAKES.test(e.type) || e.worn?.[slot]) continue;
      (e.worn ??= [null, null, null, null])[slot] = { ...it, count: 1 }; if (e.type !== 'armor_stand') { if (!e.sure?.includes(slot)) (e.sure ??= []).push(slot); e.keep = true; b.rnd.long(); }
      w.env.noise('equip', [e.x, e.y, e.z], e);
    } else if (id === 'saddle') {
      if (e.saddle || !(HOG.test(e.type) ? grown : HORSE.test(e.type) ? tamed(e) : SEA.test(e.type) && grown && tamed(e))) continue; e.saddle = true; if (HOG.test(e.type)) say(`entity.${e.type}.saddle`); else worn(w, e, b, 'saddle');
    } else if (kit) {
      const [, of, what] = kit; if (e.barding) continue;
      if (what === 'horse_armor' ? /^(zombie_)?horse$/.test(e.type) && tamed(e) && ARMOR[of] : what === 'nautilus_armor' ? SEA.test(e.type) && grown && tamed(e) && ARMOR[of] : false) { e.guard = ARMOR[of]; worn(w, e, b, 'armor'); }
      else if (what === 'carpet' && LLAMA.test(e.type) && tamed(e)) say('entity.llama.swag'); else if (what === 'harness' && e.type === 'happy_ghast' && grown) say('entity.happy_ghast.equip', 4); else continue;
      e.barding = of;
    } else continue;
    w.changed.add(e); return true;
  }
  return false;
}
/** сундук — приручённому ослу, мулу, ламе; звука нет */
export function chested(w: Mobs, list: Mob[]) { const e = list.find(e => e.hp > 0 && CHESTED.test(e.type) && !e.pack && e.tame); if (!e) return false; e.pack = []; w.changed.add(e); return true; }
/** ножницы: срезать поводки или остричь */
export const sheared = (w: Mobs, list: Mob[]) => list.some(e => snip(w, e) || WOOL.test(e.type) && e.hp > 0 && w.use(e, 'shears') === 'shear');
/** чем записан окрас рыбы в предмете-ведре */
export const PARTS: Record<string, string[]> = { salmon: ['minecraft:salmon/size'], tropical_fish: ['minecraft:tropical_fish/pattern', 'minecraft:tropical_fish/base_color', 'minecraft:tropical_fish/pattern_color'], axolotl: ['minecraft:axolotl/variant'] };
/** из ведра: окрас, возраст, здоровье; такой сам не исчезнет */
export function poured(w: Mobs, e: Mob, it: It) {
  const c = it.components as Record<string, any> | undefined, d = c?.['minecraft:bucket_entity_data'], skin = PARTS[e.type]?.map(q => c?.[q]).filter(Boolean).join(':'); e.keep = true;
  if (skin) e.skin = skin; const inner = c?.['minecraft:sulfur_cube_content']?.id; if (inner) e.grip = { id: inner, count: 1 };
  if (d?.Age) { if (e.type === 'tadpole') e.mem = { age: d.Age }; else w.setAge(e, d.Age); } if (d?.Health) e.hp = d.Health; w.changed.add(e);
}
