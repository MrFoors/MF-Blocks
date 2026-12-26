// Прочность вещей и броня без браузера. Числа — из игры (gen/items.ts: GEAR, DAMAGE_TAGS), правила: ItemStack.hurtAndBreak, Item.getBarWidth / getBarColor,
// Player.hurtArmor, CombatRules.getDamageAfterAbsorb. Износ — компонент minecraft:damage. Чары — charms.ts
import { DAMAGE_TAGS, GEAR } from '../world/gen/items.ts';
import { bare, type It } from './inventory.ts';
import { charmsOf, lasting } from './charms.ts';

const DMG = 'minecraft:damage', of = (it: It) => GEAR[bare(it.id)];
export const maxDamage = (it: It) => of(it)?.d ?? 0;
export const damageOf = (it: It) => Math.min(maxDamage(it), ((it.components ?? {}) as Record<string, number>)[DMG] ?? 0);
export function withDamage(it: It, v: number): It {
  const { [DMG]: _, ...rest } = (it.components ?? {}) as Record<string, unknown>, c = v > 0 ? { ...rest, [DMG]: v } : rest;
  const { components: __, ...bareIt } = it; return Object.keys(c).length ? { ...bareIt, components: c } : bareIt;
}
/** износ на n: null — сломалась; у вещи без прочности ничего не меняется */
export function hurt(it: It, n: number, rnd = Math.random): It | null { const m = maxDamage(it); if (!m || n <= 0 || (n = lasting(it, n, rnd)) <= 0) return it; const d = damageOf(it) + n; return d >= m ? null : withDamage(it, d); }
/** износ за сломанный блок (Tool.damagePerBlock): блок без твёрдости (трава, факел) не изнашивает; ножницы — любой, кроме огня */
export const mineWear = (it: It, hardness: number, block: string) => bare(it.id) === 'shears' ? /^(soul_)?fire$/.test(block) ? 0 : of(it)?.t ?? 0 : hardness ? of(it)?.t ?? 0 : 0;
/** полоска прочности: ширина 0…13 и цвет (зелёный → красный); целая — null */
export function bar(it: It): { w: number, hue: number } | null { const m = maxDamage(it), d = damageOf(it); return m && d > 0 ? { w: Math.max(0, Math.min(13, Math.round(13 - d * 13 / m))), hue: Math.max(0, (m - d) / m) * 120 } : null; }

/** слоты брони инвентаря: ботинки, поножи, нагрудник, шлем */
export const ARMOR = [36, 37, 38, 39] as const; const PLACE = ['feet', 'legs', 'chest', 'head'];
/** броня и твёрдость надетого (Attributes.ARMOR — не больше 30, ARMOR_TOUGHNESS — не больше 20) */
export function armorOf(items: (It | null)[]): [number, number] {
  let a = 0, t = 0; ARMOR.forEach((s, i) => { const g = items[s] && of(items[s]!); if (g?.s === PLACE[i]) { a += g.ar ?? 0; t += g.to ?? 0; } }); return [Math.min(30, a), Math.min(20, t)];
}
const f = Math.fround;
/** сколько урона пройдёт сквозь броню */
export function absorb(dmg: number, armor: number, tough: number) {
  const t = f(2 + f(tough / 4)), real = Math.min(20, Math.max(f(armor * f(.2)), f(armor - f(dmg / t)))); return f(dmg * f(1 - f(real / 25)));
}
const type = (src: string) => src.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
/** удар: износ надетого (урон / 4, не меньше 1; незерит от огня — нет) и урон после брони; урон мимо брони (падение, вода, горение…) — как есть */
export function guard(items: (It | null)[], src: string, dmg: number): { dmg: number, broke: boolean } {
  const s = type(src); if (DAMAGE_TAGS.bypassesArmor.includes(s) || dmg <= 0) return { dmg, broke: false };
  if (s.startsWith('falling_') && items[39]) { const it = items[39], g = of(it); if (g?.h && g.d) items[39] = hurt(it, Math.floor(Math.max(1, dmg / 4))); dmg = f(dmg * f(.75)); } // DAMAGES_HELMET: шлем (и тыква) принимает четверть
  const [a, t] = armorOf(items), fire = DAMAGE_TAGS.isFire.includes(s), n = Math.floor(Math.max(1, dmg / 4)); let broke = false;
  for (const i of ARMOR) { const it = items[i], g = it && of(it); if (!it || !g?.h || !g.d || g.f && fire) continue; items[i] = hurt(it, n); if (!items[i]) broke = true; }
  return { dmg: absorb(dmg, a, t), broke };
}
/** починка в сетке крафта (RepairItemRecipe): две одинаковые вещи — остатки складываются и ещё 5% */
export function repair(a: It, b: It): It | null {
  const m = maxDamage(a); if (!m || bare(a.id) !== bare(b.id) || a.count !== 1 || b.count !== 1) return null;
  return withDamage({ id: a.id, count: 1 }, Math.max(0, m - (m - damageOf(a) + (m - damageOf(b)) + Math.floor(m * 5 / 100))));
}
/** Починка (ExperienceOrb.repairPlayerItems): опыт сначала чинит наугад одну из надетых или взятых в руки вещей — единица за два износа; остаток — дальше. slots — где искать, по порядку игры; ответ — сколько опыта осталось */
export function mend(items: (It | null)[], slots: number[], n: number, int = (k: number) => Math.floor(Math.random() * k)): number {
  while (n > 0) { const l = slots.filter(i => items[i] && damageOf(items[i]!) > 0 && charmsOf(items[i]).mending); if (!l.length) return n; const i = l[int(l.length)], it = items[i]!, d = damageOf(it), fix = Math.min(n * 2, d); items[i] = withDamage(it, d - fix); n -= Math.trunc(fix * n / (n * 2)); if (!fix) return 0; }
  return 0;
}
