// Вещи в сундуке структуры (LootTable.fill): таблица и число → что и в каких слотах. Число известно сразу, поэтому вещи кладём при
// постановке, а не при первом открытии: выйдет то же самое. ponytail: удачи нет (в игре — эффект «Удача» у открывшего)
import { GameRandom } from '../random.ts';
import { num, roll } from '../world/loot.ts';
import { TRADES } from '../world/gen/trades.ts';
import { enchant } from '../entity/npc/trade.ts';
import type { Item } from '../entity/items.ts';
import { maxStack, type Stack } from '../world/containers.ts';
import { beOf } from '../../formats/nbt.ts';
import { maxDamage, withDamage } from '../player/gear.ts';
import type { Data } from './site.ts';

const shuffle = <T>(l: T[], r: GameRandom) => { for (let i = l.length; i > 1; i--) { const k = r.int(i); [l[i - 1], l[k]] = [l[k], l[i - 1]]; } };
/** тег regular_goat_horns — рога обычных коз */
const HORNS = ['ponder', 'sing', 'seek', 'feel'].map(n => n + '_goat_horn');
const M = 'minecraft:', bare = (s: string) => s.replace(M, '');
/** ближайший клад — на него показывает карта; map — её номер */
export type Treasure = { x: number, z: number, map: number };
/** на что чары ложатся случайно (supported_items) — шире, чем у зачарователя: таблица сделок знает только своё. Металл и кожа — одинаково */
const TOOLS = /_(axe|hoe|shovel|pickaxe)$/, BLADE = /_(sword|axe)$/, SWORD = /_sword$/, ARMOR = /_(helmet|chestplate|leggings|boots)$/, FEET = /_boots$/, HEAD = /_helmet$/, ANY = /_(axe|hoe|shovel|pickaxe|sword|helmet|chestplate|leggings|boots)$/;
const FITS: Record<string, RegExp> = { protection: ARMOR, fire_protection: ARMOR, blast_protection: ARMOR, projectile_protection: ARMOR, thorns: ARMOR, binding_curse: ARMOR, feather_falling: FEET, depth_strider: FEET, frost_walker: FEET, respiration: HEAD, aqua_affinity: HEAD,
  sharpness: BLADE, smite: BLADE, bane_of_arthropods: BLADE, knockback: SWORD, fire_aspect: SWORD, looting: SWORD, sweeping_edge: SWORD, efficiency: TOOLS, silk_touch: TOOLS, fortune: TOOLS, unbreaking: ANY, mending: ANY, vanishing_curse: ANY };
/** чары на выбор: тег, одна или список */ const charms = (o: string | string[]) => typeof o === 'string' && o[0] === '#' ? TRADES.tags['enchantment/tradeable'] : [o].flat().map(bare);
/** таблица добычи вместе с теми, на которые она ссылается (NestedLootTable): те встают на место имени */
export async function lootTable(get: (path: string) => Promise<any>, name: string): Promise<any> {
  const t = await get(`loot_table/${bare(name)}.json`); await Promise.all((t.pools ?? []).flatMap((p: any) => p.entries).map(async (e: any) => { if (bare(e.type) === 'loot_table' && typeof e.value === 'string') e.value = await lootTable(get, e.value); })); return t;
}
/** функции предмета в сундуках. Чары — из сделок жителей: список «случайной добычи» в игре тот же, что «продаваемых». ponytail: проверено на коже, золоте, удочке и книгах */
export const shape = (r: Pick<GameRandom, 'int' | 'float'>, treasure?: Treasure) => (f: any, it: Item): Item => {
  const put = (k: string, v: unknown): Item => ({ ...it, components: { ...it.components as object, [M + k]: v } });
  switch (bare(f.type)) {
    case 'set_stew_effect': { const e = f.effects[r.int(f.effects.length)], t = num(e.duration, { rnd: r }), ticks = bare(e.type) === 'saturation' ? t : t * 20; return put('suspicious_stew_effects', [{ id: e.type, ...(ticks === 160 ? {} : { duration: ticks }) }]); } // 160 тиков игра не пишет
    case 'enchant_randomly': { const book = bare(it.id) === 'book', l = charms(f.options).filter(e => book || TRADES.enchants[e].items.includes(bare(it.id)) || FITS[e]?.test(it.id)), e = l[r.int(l.length)], v = { [M + e]: 1 + (TRADES.enchants[e].max > 1 ? r.int(TRADES.enchants[e].max) : 0) };
      return book ? { ...put('stored_enchantments', v), id: M + 'enchanted_book' } : put('enchantments', v); }
    case 'enchant_with_levels': { const book = bare(it.id) === 'book', l = enchant(r, bare(it.id), num(f.levels, { rnd: r }), charms(f.options)); if (!l.length) return it; const v = Object.fromEntries(l.map(([e, n]) => [M + e, n]));
      return book ? { ...put('stored_enchantments', v), id: M + 'enchanted_book' } : put('enchantments', v); }
    case 'set_instrument': { const l = HORNS; return put('instrument', M + l[r.int(l.length)]); }
    case 'set_damage': { const m = maxDamage(it); return m ? withDamage(it, Math.floor(Math.fround(Math.fround(1 - Math.min(1, Math.max(0, num(f.damage, { rnd: r })))) * m))) : it; } // доля целого
    case 'set_ominous_bottle_amplifier': return put('ominous_bottle_amplifier', Math.min(4, Math.max(0, num(f.amplifier, { rnd: r }))));
    case 'set_enchantments': { const book = bare(it.id) === 'book', v = Object.fromEntries(Object.entries(f.enchantments).map(([k, n]) => [M + bare(k), num(n, { rnd: r })])); return book ? { ...put('stored_enchantments', v), id: M + 'enchanted_book' } : put('enchantments', v); }
    case 'set_components': return { ...it, components: { ...it.components as object, ...f.components } };
    case 'set_potion': return put('potion_contents', { potion: f.id });
    case 'set_name': return put(f.target ?? 'custom_name', f.name);
    case 'exploration_map': return treasure ? { ...it, components: { ...it.components as object, [M + 'map_id']: treasure.map, [M + 'map_decorations']: { '+': { type: f.decoration, x: treasure.x, z: treasure.z, rotation: 180 } } } } : it;
    case 'filtered': return Object.keys(f.item_filter.predicates).every(k => k in (it.components as object ?? {})) ? it : { ...it, count: 0 }; // клада в мире нет — в игре карты тоже нет
  }
  return it;
};
/** данные блока постройки → что лежит в мире: сундук — вещи по таблице и числу, странный песок — одна вещь, остальное — как в схемах */
export function contents(d: Data, table?: any, treasure?: Treasure, slots = 27) {
  if (!table) return beOf(d); const l = chest(table, BigInt(d.LootTableSeed!), treasure, slots, d.biome); return d.id === 'minecraft:brushable_block' || d.id === 'minecraft:decorated_pot' ? beOf({ item: l[0] }) : { Items: l };
}
export function chest(table: any, seed: bigint, treasure?: Treasure, slots = 27, biome?: string): Stack[] {
  const r = new GameRandom(seed), range = (a: number, b: number) => a >= b ? a : r.int(b - a + 1) + a;
  const got = roll(table, { name: '', props: {}, rnd: r, biome, at: () => undefined, more: shape(r, treasure) }).flatMap(i => { const m = maxStack(i.id), l = []; for (let n = i.count; n > 0; n -= m) l.push({ ...i, count: Math.min(m, n) }); return l; });
  const free = Array.from({ length: slots }, (_, i) => i); shuffle(free, r);
  // стопки делятся на части, пока есть место (shuffleAndSplitItems)
  const one = got.filter(i => i.count === 1), many = got.filter(i => i.count > 1);
  while (slots - one.length - many.length > 0 && many.length) {
    const a = many.splice(range(0, many.length - 1), 1)[0], n = range(1, Math.floor(a.count / 2)), b = { ...a, count: n }; a.count -= n;
    (a.count > 1 && r.bool() ? many : one).push(a); (b.count > 1 && r.bool() ? many : one).push(b);
  }
  one.push(...many); shuffle(one, r);
  return one.slice(0, slots).map(i => ({ Slot: free.pop()!, id: i.id, count: i.count, ...(i.components ? { components: i.components } : {}) })).sort((a, b) => a.Slot - b.Slot);
}
