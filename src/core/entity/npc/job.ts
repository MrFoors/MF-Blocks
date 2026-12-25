// Профессии и одежда жителя (VillagerProfession, VillagerType)
import type { Gossips } from './gossip.ts';
import type { Deal } from './trade.ts';

export const JOBS = ['armorer', 'butcher', 'cartographer', 'cleric', 'farmer', 'fisherman', 'fletcher', 'leatherworker', 'librarian', 'mason', 'shepherd', 'toolsmith', 'weaponsmith'] as const;
export type Job = typeof JOBS[number];
/** профессия места; у кровати и колокола её нет */
export const jobOf = (place?: string) => JOBS.find(j => j === place);

/** данные жителя (VillagerData): одежда, профессия, уровень 1…5, опыт торговли; сколько ещё качает головой */
export type Folk = { type: string, job: string, rank: number, xp: number, no?: number,
  /** сделки; когда пополнял (тик мира) и сколько раз за день; сколько тиков лечится (новый уровень) */ deals?: Deal[], stock?: number, stocked?: number, heal?: number, /** сыт: 12 — хватит на ребёнка */ food?: number,
  /** сплетни (gossip.ts) и когда последний раз забывались */ gossip?: Gossips, faded?: number };

const CLOTHES: Record<string, string> = {
  desert: 'badlands desert eroded_badlands wooded_badlands', jungle: 'bamboo_jungle jungle sparse_jungle', savanna: 'savanna_plateau savanna windswept_savanna', swamp: 'swamp mangrove_swamp',
  snow: 'deep_frozen_ocean frozen_ocean frozen_river ice_spikes snowy_beach snowy_taiga snowy_plains grove snowy_slopes frozen_peaks jagged_peaks', taiga: 'old_growth_spruce_taiga old_growth_pine_taiga windswept_gravelly_hills windswept_hills taiga windswept_forest',
};
/** VillagerType.byBiome */
export const clothesOf = (biome: string) => Object.keys(CLOTHES).find(k => CLOTHES[k].split(' ').includes(biome)) ?? 'plains';
