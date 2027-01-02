// Заготовки суперплоского мира (flat_level_generator_preset, порядок — тег visible) и строка «чем поделиться» (PresetFlatWorldScreen): слои снизу вверх «2*minecraft:dirt», потом биом
import { info } from './game.ts';
import type { Flat } from './opts.ts';

/** имя, предмет-значок, что внутри */
export const PRESETS: [string, string, Flat][] = [
  ['classic_flat', 'grass_block', {'layers': [['bedrock', 1], ['dirt', 2], ['grass_block', 1]], 'biome': 'plains', 'sets': ['villages']}],
  ['tunnelers_dream', 'stone', {'layers': [['bedrock', 1], ['stone', 230], ['dirt', 5], ['grass_block', 1]], 'biome': 'windswept_hills', 'features': true, 'sets': ['mineshafts', 'strongholds']}],
  ['water_world', 'water_bucket', {'layers': [['bedrock', 1], ['deepslate', 64], ['stone', 5], ['dirt', 5], ['gravel', 5], ['water', 90]], 'biome': 'deep_ocean', 'sets': ['ocean_monuments', 'ocean_ruins', 'shipwrecks']}],
  ['overworld', 'short_grass', {'layers': [['bedrock', 1], ['stone', 59], ['dirt', 3], ['grass_block', 1]], 'biome': 'plains', 'lakes': true, 'features': true, 'sets': ['mineshafts', 'pillager_outposts', 'ruined_portals', 'strongholds', 'villages']}],
  ['snowy_kingdom', 'snow', {'layers': [['bedrock', 1], ['stone', 59], ['dirt', 3], ['grass_block', 1], ['snow', 1]], 'biome': 'snowy_plains', 'sets': ['igloos', 'villages']}],
  ['bottomless_pit', 'feather', {'layers': [['cobblestone', 2], ['dirt', 3], ['grass_block', 1]], 'biome': 'plains', 'sets': ['villages']}],
  ['desert', 'sand', {'layers': [['bedrock', 1], ['stone', 3], ['sandstone', 52], ['sand', 8]], 'biome': 'desert', 'features': true, 'sets': ['desert_pyramids', 'mineshafts', 'strongholds', 'villages']}],
  ['redstone_ready', 'redstone', {'layers': [['bedrock', 1], ['stone', 3], ['sandstone', 116]], 'biome': 'desert', 'sets': []}],
  ['the_void', 'barrier', {'layers': [['air', 1]], 'biome': 'the_void', 'features': true, 'sets': []}],
];
/** без «Настроить» (FlatLevelGeneratorSettings.getDefault): как Classic Flat, но и с крепостями */
export const CLASSIC: Flat = { layers: [['bedrock', 1], ['dirt', 2], ['grass_block', 1]], biome: 'plains', sets: ['strongholds', 'villages'] };
const bare = (s: string) => s.replace(/^minecraft:/, ''), TALL = 384;
export const flatText = (f: Flat) => f.layers.map(([n, k]) => `${k === 1 ? '' : k + '*'}minecraft:${n}`).join(',') + ';minecraft:' + f.biome;
/** строка → мир; озёра, украшения и постройки — от выбранной заготовки. Ошибка в слоях — Classic Flat, незнакомый биом — равнина, как в игре */
export function flatOf(text: string, from: Flat, biomes: string[], known = (n: string) => n === 'air' || !!info('minecraft:' + n)): Flat {
  const [l, b] = text.split(';'), layers: Flat['layers'] = []; let low = 0;
  for (const q of l.split(',')) { const i = q.indexOf('*'), n = bare(q.slice(i + 1).trim()), k = i < 0 ? 1 : /^[+-]?\d+$/.test(q.slice(0, i)) ? Math.max(0, +q.slice(0, i)) : NaN; if (Number.isNaN(k) || !known(n)) return CLASSIC; if (low < TALL) { layers.push([n, Math.min(k, TALL - low)]); low += k; } }
  const biome = bare(b ?? 'plains'); return { ...from, layers, biome: biomes.includes(biome) ? biome : 'plains' };
}
