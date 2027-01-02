// Где моб может появиться из рассадника (SpawnPlacements.checkSpawnRules с причиной SPAWNER, Mob.checkSpawnRules, getWalkTargetValue). Опора для рассадника не важна, свет — важен.
// Обычное появление (опора, небо, высота) — natural.ts. ponytail: высоты относительно моря (рыбы, черепаха, оцелот) не сверяются — в постройке моря нет
import { f32 } from './base.ts';
import { fluidOf } from '../world/fluid.ts';

export type Dice = { int: (n: number) => number, float: () => number, double: () => number };
/** клетка и что вокруг: блок со сдвигом, свет — блоков, неба, вместе с учётом ночи (getMaxLocalRawBrightness), сложность */
export type Spot = { at: (dx: number, dy: number, dz: number) => string | undefined, block: number, sky: number, raw: number, diff: number, biome: string, /** высота, выше которой пусто */ top: number, y: number, /** Незер: мобы появляются и у света блоков, до 7 включительно; сам мир чуть светлее */ hell?: boolean, /** Край: монстры — при любом свете неба, но не у света блоков; сам мир заметно светлее */ end?: boolean };

const names = (l: string) => new RegExp(`^minecraft:(${l.replaceAll(' ', '|')})(\\[|$)`), GRASS = names('grass_block');
/** летучей мыши: порода обычного мира */ export const canopy = names('stone granite diorite andesite tuff deepslate');
/** в мирной сложности не бывает (EntityType.notInPeaceful) */
export const HOSTILE = /^(blaze|bogged|breeze|cave_spider|creaking|creeper|drowned|elder_guardian|enderman|endermite|evoker|ghast|guardian|hoglin|husk|magma_cube|parched|phantom|piglin_brute|pillager|ravager|silverfish|skeleton|slime|spider|stray|vex|vindicator|warden|witch|wither|wither_skeleton|zoglin|zombie|zombie_villager|zombified_piglin)$/;
/** Monster.isDarkEnoughToSpawn */
export const dark = (q: Spot, r: Dice) => !(q.sky > r.int(32)) && (q.end ? q.block <= 0 : q.hell ? q.raw <= 7 : q.block <= 0 && q.raw <= r.int(8));
export const bright = (q: Spot) => Math.max(q.sky, q.block) > 8, on = (re: RegExp) => (q: Spot) => re.test(q.at(0, -1, 0) ?? 'minecraft:air') && bright(q), always = () => true;
const wet = (s: string | undefined) => fluidOf(s)?.t === 'water', fishy = (q: Spot) => wet(q.at(0, -1, 0)) && /^minecraft:water\b/.test(q.at(0, 1, 0) ?? '');
const nether = (q: Spot) => !/^minecraft:nether_wart_block$/.test(q.at(0, -1, 0) ?? ''), covered = (q: Spot) => { for (let d = 1; q.y + d <= q.top; d++) { const s = q.at(0, d, 0); if (s && !wet(s)) return true; } return false; };
const animal = on(GRASS), LAND = 'terracotta white_terracotta yellow_terracotta orange_terracotta red_terracotta brown_terracotta light_gray_terracotta';
const RULES: Record<string, (q: Spot, r: Dice) => boolean> = {
  // свет не важен (checkAnyLightMonsterSpawnRules, checkMobSpawnRules)
  ...Object.fromEntries('blaze breeze zoglin silverfish endermite slime magma_cube sulfur_cube iron_golem snow_golem villager wandering_trader phantom shulker ender_dragon allay copper_golem tadpole bee piglin_brute sniffer zombie_nautilus'.split(' ').map(n => [n, always])),
  hoglin: nether, piglin: nether, zombified_piglin: nether, ghast: (_q, r) => r.int(20) === 0, ocelot: (_q, r) => r.int(3) !== 0, pillager: q => !(q.block > 8),
  guardian: (q, r) => (r.int(20) === 0 || covered(q)) && wet(q.at(0, -1, 0)), strider: q => { let d = 1; while (fluidOf(q.at(0, d, 0))?.t === 'lava') d++; return !q.at(0, d, 0); },
  bat: (q, r) => { if (!covered(q) || r.int(2)) return false; return !(q.raw > r.int(4)) && canopy.test(q.at(0, -1, 0) ?? ''); },
  cod: fishy, salmon: fishy, pufferfish: fishy, tropical_fish: fishy, squid: fishy, dolphin: fishy, nautilus: fishy, glow_squid: q => Math.max(q.sky, q.block) === 0 && /^minecraft:water\b/.test(q.at(0, 0, 0) ?? ''), axolotl: q => names('clay').test(q.at(0, -1, 0) ?? ''),
  skeleton_horse: bright, polar_bear: q => /frozen_ocean$/.test(q.biome) ? on(names('ice'))(q) : animal(q), turtle: on(names('sand red_sand suspicious_sand')), mooshroom: on(names('mycelium')), camel: on(names('sand red_sand suspicious_sand')),
  frog: on(names('grass_block mud mangrove_roots muddy_mangrove_roots')), fox: on(names('grass_block snow snow_block podzol coarse_dirt')), wolf: on(names('grass_block snow snow_block coarse_dirt podzol')), rabbit: on(names('grass_block snow snow_block sand')),
  goat: on(names('grass_block stone snow snow_block packed_ice gravel')), armadillo: on(names(`grass_block ${LAND} red_sand coarse_dirt`)), parrot: on(/^minecraft:(grass_block\b|air$|\w+_leaves\b|\w+_(log|wood|stem|hyphae)\b)/),
};
RULES.elder_guardian = RULES.guardian;
const ANIMALS = /^(cow|pig|sheep|chicken|horse|donkey|mule|llama|trader_llama|cat|panda|happy_ghast)$/;
/** SpawnPlacements.checkSpawnRules: можно ли в этой клетке; остальные монстры — только в темноте */
export function allowed(type: string, q: Spot, r: Dice) { if (HOSTILE.test(type) && q.diff === 0) return false; return (RULES[type] ?? (ANIMALS.test(type) ? animal : dark))(q, r); }

// PathfinderMob.checkSpawnRules: getWalkTargetValue ≥ 0. Монстру — свет меньше 12, животному — трава или свет от 12
const CALM = /^(enderman|pillager|creaking|warden|bee|axolotl|nautilus|zombie_nautilus|hoglin|strider|happy_ghast|slime|magma_cube|sulfur_cube|ghast|phantom|shulker|ender_dragon|bat|cod|salmon|pufferfish|tropical_fish|squid|glow_squid|dolphin|tadpole|villager|wandering_trader|iron_golem|snow_golem|copper_golem|allay)$/;
/** LevelReader.getPathfindingCostFromLightLevels */
const glow = (raw: number, air: number) => { const v = f32(raw / 15), l = f32(v / f32(4 - f32(3 * v))); return f32(air + l * (1 - air) - .5); };
const HOST = /^minecraft:(stone|cobblestone|(mossy_|cracked_|chiseled_)?stone_bricks|deepslate)\b/;
export function likes(type: string, q: Spot) {
  if (CALM.test(type)) return true; const below = q.at(0, -1, 0) ?? '', v = glow(q.raw, q.end ? .25 : q.hell ? f32(.1) : 0);
  if (HOSTILE.test(type) || type === 'piglin') return type === 'silverfish' && HOST.test(below) || /guardian$/.test(type) && wet(q.at(0, 0, 0)) || -v >= 0;
  return type === 'turtle' && (wet(q.at(0, 0, 0)) || /^minecraft:(red_|suspicious_)?sand\b/.test(below)) || (type === 'mooshroom' ? names('mycelium') : GRASS).test(below) || v >= 0;
}
/** checkSpawnObstruction: кому жидкость не мешает; кому мешает только она */
export const SWIMS = /^(cod|salmon|pufferfish|tropical_fish|squid|glow_squid|dolphin|axolotl|nautilus|zombie_nautilus|guardian|elder_guardian|drowned|strider|tadpole)$/;
/** getSpawnAABB: насколько больше места ищет (spawnDimensionsScale) */
export const ROOM: Record<string, number> = { slime: 4, magma_cube: 4 };
/** серный куб в MOBS — взрослый; пока игра ищет ему место, он вдвое меньше */ export const BORN: Record<string, number> = { sulfur_cube: .5 };
