// Чья это громкость (SoundSource): у игры вид звука стоит при каждом вызове, у нас — по имени события, исключения — ниже. Без браузера; проверка — tests/sound-kind.test.ts
import { KIN } from '../core/world/gen/items.ts';
export const KINDS = ['music', 'record', 'weather', 'block', 'hostile', 'neutral', 'player', 'ambient', 'voice', 'ui'] as const;
export type SoundKind = (typeof KINDS)[number];
/** чудовища по списку мобов, а голос у них — как у животных (getSoundSource не переопределён) */ const TAME = new Set(['zombie_horse', 'zombie_nautilus', 'camel_husk', 'sulfur_cube']);
/** не мобы: чей звук */
const THINGS: Record<string, SoundKind> = { player: 'player', item: 'player', experience_orb: 'player', experience_bottle: 'neutral', tnt: 'block', lightning_bolt: 'weather', firework_rocket: 'ambient', shulker_bullet: 'hostile', hostile: 'hostile', generic: 'player' };
const ODD: [RegExp, SoundKind][] = [
  [/^entity\.generic\.(explode|extinguish_fire)$/, 'block'], [/^entity\.arrow\.shoot$/, 'player'],
  [/^(music_disc|block\.note_block|item\.goat_horn)\./, 'record'], [/^block\.portal\.(trigger|travel)$/, 'ambient'],
  [/^ui\.(stonecutter|loom|cartography_table)\./, 'block'], [/^ui\.hud\./, 'player'],
  [/^item\.(bucket\.empty|flintandsteel|firecharge|bone_meal|crop|nether_wart|axe|hoe|shovel|honeycomb|dye|ink_sac|glow_ink_sac|book|brush|chorus_fruit)/, 'block'], [/^item\.bottle\.(fill|empty)/, 'neutral'],
  [/^event\.raid\./, 'neutral'],
];
const FIRST: Record<string, SoundKind> = { music: 'music', weather: 'weather', block: 'block', ambient: 'ambient', ui: 'ui', particle: 'block' };
export function kindOf(ev: string): SoundKind {
  for (const [r, k] of ODD) if (r.test(ev)) return k; const [a, b] = ev.split('.');
  return a === 'entity' ? THINGS[b] ?? (KIN[b] === 'monster' && !TAME.has(b) ? 'hostile' : 'neutral') : FIRST[a] ?? 'player'; // item, enchant, event.mob_effect — игрок
}
/** у этих своего голоса нет — говорят голосом родни, и ползунок на двоих */ export const KINDRED: Record<string, string> = { spider: 'cave_spider', llama: 'trader_llama' };
/** у кого отдельный ползунок (просил пользователь 2027-01-02; в игре такого нет): все мобы со своим голосом */
export const VOICED = [...Object.keys(KIN), 'villager', 'iron_golem', 'snow_golem', 'copper_golem'].filter(m => !/^(giant|illusioner)$/.test(m) && !Object.values(KINDRED).includes(m));
const LONG = [...VOICED].sort((a, b) => b.length - a.length), OWNER = new Map<string, string | undefined>([['puffer_fish', 'pufferfish'], ['ghastling', 'happy_ghast'], ['small_sulfur_cube', 'sulfur_cube'], ...VOICED.map(m => [m, m] as [string, string])]);
/** чей голос: «entity.wolf_cute.ambient» — волк, «entity.baby_pig.hurt» — свинья; не моб — нет */
export function mobOf(ev: string): string | undefined {
  if (!ev.startsWith('entity.')) return; const b = ev.split('.')[1]; if (!OWNER.has(b)) { const n = b.replace(/^baby_/, ''); OWNER.set(b, LONG.find(m => n === m || n.startsWith(m + '_'))); } return OWNER.get(b);
}
/** настройка этого вида (gfx); у музыки — прежняя */ export const volKey = (k: SoundKind) => k === 'music' ? 'music' : 'v_' + k;
