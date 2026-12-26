// Чары в деле (EnchantmentHelper): Прочность, Эффективность, Острота с роднёй, защиты брони. Числа — из Enchantments. Шёлковое касание и Удача — в world/loot.ts.
import { ANVIL, CHARMS } from '../world/gen/items.ts';

type Thing = { id: string, components?: unknown };
/** чары вещи: имя без minecraft: → уровень */
export type Levels = Record<string, number>;
const f = Math.fround, bare = (s: string) => s.replace(/^minecraft:/, ''), NONE: Levels = {}, SUIT = new Set(ANVIL.sets[ANVIL.on.protection]), SMITE = new Set(CHARMS.smite), BANE = new Set(CHARMS.bane), SEA = new Set(CHARMS.impale);
export function charmsOf(it: Thing | null | undefined): Levels {
  const c = (it?.components as Record<string, any> | undefined)?.['minecraft:enchantments']; if (!c) return NONE; const out: Levels = {}; for (const [k, v] of Object.entries(c.levels ?? c)) out[bare(k)] = v as number; return out;
}
/** Прочность (RemoveBinomial): каждая единица износа не берётся с шансом; у брони он меньше. ponytail: за раз больше 128 единиц игра считает приближённо, мы — по одной */
export function lasting(it: Thing, n: number, rnd: () => number = Math.random) {
  const l = charmsOf(it).unbreaking; if (!l) return n; const p = SUIT.has(bare(it.id)) ? f(2 * l / (10 + 5 * (l - 1))) : f(l / (l + 1)); let left = n; for (let i = 0; i < n; i++) if (rnd() < p) left--; return left;
}
const kind = (src: string) => src.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
/** очки защиты от чар брони (getDamageProtection); src — вид урона */
export function ward(worn: (Thing | null | undefined)[], src: string) {
  const t = CHARMS.damage[kind(src)] ?? []; if (t.includes('sure')) return 0; let n = 0;
  for (const it of worn) { const c = it && charmsOf(it); if (!c || c === NONE) continue; n += (c.protection ?? 0) + (t.includes('fire') ? 2 * (c.fire_protection ?? 0) : 0) + (t.includes('fall') ? 3 * (c.feather_falling ?? 0) : 0) + (t.includes('blast') ? 2 * (c.blast_protection ?? 0) : 0) + (t.includes('shot') ? 2 * (c.projectile_protection ?? 0) : 0); }
  return n;
}
/** CombatRules.getDamageAfterMagicAbsorb: очко — 4 %, больше 20 не считается */
export const magic = (dmg: number, pts: number) => f(dmg * f(1 - f(Math.max(0, Math.min(20, pts)) / 25)));
/** урон после чар брони; голод и бездну они не держат */
export function warded(worn: (Thing | null | undefined)[], src: string, dmg: number) { const t = CHARMS.damage[kind(src)] ?? []; if (t.includes('noCharm') || t.includes('noEffect')) return dmg; const n = ward(worn, src); return n > 0 ? magic(dmg, n) : dmg; }
/** добавка к удару: Острота — всем, Небесная кара — нежити, Бич членистоногих — паукам и прочим, Пронзатель — морским */
export const bite = (c: Levels | undefined, type: string) => !c ? 0 : (c.sharpness ? 1 + .5 * (c.sharpness - 1) : 0) + (c.smite && SMITE.has(type) ? 2.5 * c.smite : 0) + (c.bane_of_arthropods && BANE.has(type) ? 2.5 * c.bane_of_arthropods : 0) + (c.impaling && SEA.has(type) ? 2.5 * c.impaling : 0);
/** Бич членистоногих замедляет (IV) на 1,5…1,5 + 0,5 за уровень секунд; 0 — не этого */
export const numb = (c: Levels | undefined, type: string, rnd: () => number = Math.random) => c?.bane_of_arthropods && BANE.has(type) ? Math.round((1.5 + rnd() * .5 * (c.bane_of_arthropods - 1)) * 20) : 0;
const sum = (worn: (Thing | null | undefined)[], id: string) => worn.reduce((n, it) => n + (it ? charmsOf(it)[id] ?? 0 : 0), 0);
/** Огнеупорность: горит короче на 15 % за уровень */ export const scorch = (worn: (Thing | null | undefined)[]) => Math.max(0, 1 - .15 * sum(worn, 'fire_protection'));
/** Взрывоустойчивость: взрыв отбрасывает слабее на 15 % за уровень */ export const steady = (worn: (Thing | null | undefined)[]) => Math.max(0, 1 - .15 * sum(worn, 'blast_protection'));
/** Разящий клинок: доля урона удара, что достаётся соседям */ export const edge = (c: Levels | undefined) => c?.sweeping_edge ? f(c.sweeping_edge / (c.sweeping_edge + 1)) : 0;
/** Сила: добавка к урону стрелы до умножения на скорость */ export const draw = (c: Levels) => c.power ? 1 + .5 * (c.power - 1) : 0;
/** Шипы: у каждой вещи свой шанс — 15 % за уровень; ответ — урон ударившему и какие вещи износились (на 2) */
export function thorns(worn: (Thing | null | undefined)[], rnd: () => number = Math.random, hit: () => number = Math.random) { const out: { dmg: number, i: number }[] = []; worn.forEach((it, i) => { const l = it && charmsOf(it).thorns; if (l && rnd() < f(.15 * l)) out.push({ dmg: f(hit() * 4 + 1), i }); }); return out; }
/** Тягун: с какой силой тянет (TRIDENT_SPIN_ATTACK_STRENGTH) */ export const surge = (l = 0) => l ? 1.5 + .75 * (l - 1) : 0;
/** Быстрая перезарядка: за сколько тиков заряжается арбалет (CrossbowItem.getChargeDuration) */ export const loadTime = (l = 0) => Math.floor(f(1.25 - .25 * l) * 20);
/** Порыв ветра: во сколько раз сильнее толкает ветер от удара булавой */ export const burst = (l = 0) => f([0, 1.2, 1.75, 2.2][l] ?? 1.5 + .35 * (l - 1));
/** Подводное дыхание: тратится ли в этот тик воздух (decreaseAirSupply) */ export const gasps = (l: number, rnd: () => number = Math.random) => !(l > 0 && rnd() >= 1 / (l + 1));
/** Выпад: толчок по взгляду, только вбок (ApplyEntityImpulse) */ export const lunge = (l: number, yaw: number, pitch: number) => { const k = f(.458 * l), a = yaw * Math.PI / 180, c = Math.cos(pitch * Math.PI / 180); return [-Math.sin(a) * c * k, Math.cos(a) * c * k]; };
