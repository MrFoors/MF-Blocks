// Правила игры (GameRules, 26.3): названия, разделы, значения по умолчанию — из игры. Без браузера: их знают и ядро, и страница.
// У мира хранятся только изменённые (SoloWorld.rules). LIVE — какие уже действуют: остальные на экране создания мира серые, а /gamerule так и говорит. Научил ядро правилу — допиши его сюда
export type Rule = boolean | number;
export type RuleSet = Record<string, Rule>;
/** id, раздел, по умолчанию; у чисел — от и до */
export const GAME_RULES: [string, string, Rule, number?, number?][] = [
  ['advance_time', 'updates', true], ['advance_weather', 'updates', true], ['allow_entering_nether_using_portals', 'misc', true],
  ['block_drops', 'drops', true], ['block_explosion_drop_decay', 'drops', true], ['command_blocks_work', 'misc', true],
  ['command_block_output', 'chat', true], ['drowning_damage', 'player', true], ['elytra_movement_check', 'player', true],
  ['ender_pearls_vanish_on_death', 'player', true], ['entity_drops', 'drops', true], ['fall_damage', 'player', true],
  ['fire_damage', 'player', true], ['fire_spread_radius_around_player', 'updates', 128, -1], ['forgive_dead_players', 'mobs', true],
  ['freeze_damage', 'player', true], ['global_sound_events', 'misc', true], ['immediate_respawn', 'player', false],
  ['keep_inventory', 'player', false], ['lava_source_conversion', 'updates', false], ['limited_crafting', 'player', false],
  ['locator_bar', 'player', true], ['log_admin_commands', 'chat', true], ['max_block_modifications', 'misc', 32768, 1],
  ['max_command_forks', 'misc', 65536, 0], ['max_command_sequence_length', 'misc', 65536, 0], ['max_entity_cramming', 'mobs', 24, 0],
  ['max_snow_accumulation_height', 'updates', 1, 0, 8], ['mob_drops', 'drops', true], ['mob_explosion_drop_decay', 'drops', true],
  ['mob_griefing', 'mobs', true], ['natural_health_regeneration', 'player', true], ['player_movement_check', 'player', true],
  ['players_nether_portal_creative_delay', 'player', 0, 0], ['players_nether_portal_default_delay', 'player', 80, 0], ['players_sleeping_percentage', 'player', 100, 0],
  ['projectiles_can_break_blocks', 'drops', true], ['pvp', 'player', true], ['raids', 'mobs', true],
  ['random_tick_speed', 'updates', 3, 0], ['reduced_debug_info', 'misc', false], ['respawn_radius', 'player', 10, 0],
  ['send_command_feedback', 'chat', true], ['show_advancement_messages', 'chat', true], ['show_death_messages', 'chat', true],
  ['spawner_blocks_work', 'misc', true], ['spawn_mobs', 'spawning', true], ['spawn_monsters', 'spawning', true],
  ['spawn_patrols', 'spawning', true], ['spawn_phantoms', 'spawning', true], ['spawn_wandering_traders', 'spawning', true],
  ['spawn_wardens', 'spawning', true], ['spectators_generate_chunks', 'player', true], ['spread_vines', 'updates', true],
  ['tnt_explodes', 'misc', true], ['tnt_explosion_drop_decay', 'drops', false], ['universal_anger', 'mobs', false],
  ['water_source_conversion', 'updates', true],
];
const DEF = new Map(GAME_RULES.map(r => [r[0], r[2]]));
export const LIVE = new Set([
  'send_command_feedback', 'max_block_modifications',
  'advance_time', 'advance_weather', 'random_tick_speed', 'fire_spread_radius_around_player', 'block_drops', 'spawn_mobs',
  'spawn_monsters', 'spawn_phantoms', 'spawn_patrols', 'spawn_wandering_traders', 'raids', 'natural_health_regeneration', 'fall_damage',
  'fire_damage', 'drowning_damage', 'freeze_damage', 'keep_inventory', 'immediate_respawn', 'max_entity_cramming', 'limited_crafting',
  'mob_griefing', 'mob_drops', 'entity_drops', 'tnt_explodes', 'players_sleeping_percentage', 'water_source_conversion', 'lava_source_conversion',
  'max_snow_accumulation_height', 'spawn_wardens', 'spawner_blocks_work', 'forgive_dead_players', 'ender_pearls_vanish_on_death', 'show_death_messages', 'spectators_generate_chunks',
]);
export const ruleOf = (set: RuleSet | undefined, id: string): Rule => set?.[id] ?? DEF.get(id) ?? true;
/** значение из текста: true, false или число в пределах; не годится — null */
export function parseRule(id: string, text: string): Rule | null {
  const r = GAME_RULES.find(q => q[0] === id); if (!r) return null; if (typeof r[2] === 'boolean') return text === 'true' ? true : text === 'false' ? false : null;
  const n = /^-?\d+$/.test(text) ? +text : NaN; return n >= (r[3] ?? 0) && n <= (r[4] ?? 2147483647) ? n : null;
}
/** только изменённые */
export const changed = (set: RuleSet): RuleSet => Object.fromEntries(Object.entries(set).filter(([k, v]) => v !== DEF.get(k)));
