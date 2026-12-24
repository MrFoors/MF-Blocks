// Обмен с пиглином (loot_table/gameplay/piglin_bartering): что даст за слиток золота — [вес, предмет, от, до, свойства]
import type { Item } from '../items.ts';

const M = 'minecraft:', potion = (id: string) => () => ({ [M + 'potion_contents']: { potion: M + id } });
const souls = (where: string) => (random: () => number) => ({ [M + where]: { [M + 'soul_speed']: 1 + Math.floor(random() * 3) } });
const TABLE: [number, string, number, number, ((random: () => number) => Record<string, unknown>)?][] = [
  [5, 'enchanted_book', 1, 1, souls('stored_enchantments')], [8, 'iron_boots', 1, 1, souls('enchantments')], [8, 'potion', 1, 1, potion('fire_resistance')], [8, 'splash_potion', 1, 1, potion('fire_resistance')], [10, 'potion', 1, 1, potion('water')],
  [10, 'iron_nugget', 10, 36], [10, 'ender_pearl', 2, 4], [10, 'dried_ghast', 1, 1], [20, 'string', 3, 9], [20, 'quartz', 5, 12], [40, 'obsidian', 1, 1], [40, 'crying_obsidian', 1, 3], [40, 'fire_charge', 1, 1], [40, 'leather', 2, 4],
  [40, 'soul_sand', 2, 8], [40, 'nether_brick', 2, 8], [40, 'spectral_arrow', 6, 12], [40, 'gravel', 8, 16], [40, 'blackstone', 8, 16],
];
export function barter(random: () => number): Item[] {
  let n = Math.floor(random() * TABLE.reduce((s, t) => s + t[0], 0)); const [, id, lo, hi, more] = TABLE.find(t => (n -= t[0]) < 0)!;
  return [{ id: M + id, count: lo + Math.floor(random() * (hi - lo + 1)), ...(more ? { components: more(random) } : {}) }];
}
