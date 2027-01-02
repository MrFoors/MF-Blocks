// Статистика игрока (Stats, StatFormatter, StatsCounter; StatsScreen — что за чем стоит). Без браузера: кто о чём сообщает — client/stats.ts, окно — client/ui/stats.ts.
// Счётчик — «вид:имя»: mined:stone, used:torch, killed:zombie, custom:jump. Имена — как у игры
import { bare } from './inventory.ts';

type Form = 'n' | 'time' | 'way' | 'tenth';
const list = (f: Form, s: string) => s.split(' ').map(k => [k, f] as [string, Form]);
/** общие счётчики и как их показывать */
export const CUSTOM: Record<string, Form> = Object.fromEntries([
  ...list('time', 'play_time total_world_time time_since_death time_since_rest sneak_time'),
  ...list('way', 'walk_one_cm crouch_one_cm sprint_one_cm walk_on_water_one_cm fall_one_cm climb_one_cm fly_one_cm walk_under_water_one_cm minecart_one_cm boat_one_cm pig_one_cm happy_ghast_one_cm horse_one_cm aviate_one_cm swim_one_cm strider_one_cm nautilus_one_cm'),
  ...list('tenth', 'damage_dealt damage_dealt_absorbed damage_dealt_resisted damage_taken damage_blocked_by_shield damage_absorbed damage_resisted'),
  ...list('n', 'leave_game jump drop deaths mob_kills animals_bred player_kills fish_caught talked_to_villager traded_with_villager eat_cake_slice fill_cauldron use_cauldron clean_armor clean_banner clean_shulker_box interact_with_brewingstand interact_with_beacon inspect_dropper inspect_hopper inspect_dispenser play_noteblock tune_noteblock pot_flower trigger_trapped_chest open_enderchest enchant_item play_record interact_with_furnace interact_with_crafting_table open_chest sleep_in_bed sleep_in_straw_bed open_shulker_box open_barrel interact_with_blast_furnace interact_with_smoker interact_with_lectern interact_with_campfire interact_with_cartography_table interact_with_loom interact_with_stonecutter bell_ring raid_trigger raid_win interact_with_anvil interact_with_grindstone target_hit interact_with_smithing_table'),
]);
/** столбцы вкладки «Предметы», слева направо */ export const COLUMNS = ['mined', 'broken', 'crafted', 'used', 'picked_up', 'dropped'] as const;

const two = (v: number) => v.toFixed(2);
export function format(f: Form, v: number): string {
  if (f === 'tenth') return two(v * .1); if (f === 'n') return v.toLocaleString('en-US');
  if (f === 'way') { const m = v / 100, km = m / 1000; return km > .5 ? two(km) + ' km' : m > .5 ? two(m) + ' m' : v + ' cm'; }
  const s = v / 20, min = s / 60, h = min / 60, d = h / 24, y = d / 365; return y > .5 ? two(y) + ' y' : d > .5 ? two(d) + ' d' : h > .5 ? two(h) + ' h' : min > .5 ? two(min) + ' min' : (Number.isInteger(s) ? s + '.0' : s) + ' s'; // дробь Java: 0.0
}

export class Stats {
  n: Record<string, number>; constructor(n: unknown = {}) { this.n = Object.fromEntries(Object.entries(n ?? {}).filter(([, v]) => Number.isSafeInteger(v) && v > 0)); }
  get(k: string) { return this.n[k] ?? 0; }
  add(k: string, v = 1) { if (v > 0) this.n[k] = Math.min(2147483647, this.get(k) + v); }
  reset(k: string) { delete this.n[k]; }
  /** имена, у которых в этих видах что-то есть */
  names(kinds: readonly string[]) { const s = new Set<string>(); for (const k in this.n) { const [a, b] = k.split(':'); if (kinds.includes(a)) s.add(b); } return s; }
}

/** что за блок открыл или нажал — в какой счётчик */
export function opened(block: string): string | null {
  const b = bare(block).split('[')[0]; if (/shulker_box$/.test(b)) return 'open_shulker_box'; if (/anvil$/.test(b)) return 'interact_with_anvil';
  return OPEN[b] ?? (/(^|_)copper_chest$/.test(b) ? 'open_chest' : null);
}
const OPEN: Record<string, string> = { chest: 'open_chest', trapped_chest: 'trigger_trapped_chest', ender_chest: 'open_enderchest', barrel: 'open_barrel', hopper: 'inspect_hopper', dropper: 'inspect_dropper', dispenser: 'inspect_dispenser', brewing_stand: 'interact_with_brewingstand',
  ...Object.fromEntries(['furnace', 'blast_furnace', 'smoker', 'beacon', 'crafting_table', 'stonecutter', 'cartography_table', 'grindstone', 'loom', 'smithing_table', 'lectern'].map(n => [n, 'interact_with_' + n])) };

/** рукой по котлу (CauldronInteractions): счётчики и тратится ли предмет в зачёт */
export function dipped(item: string): [string, boolean] {
  if (/_banner$/.test(item)) return ['clean_banner', false]; if (/shulker_box$/.test(item)) return ['clean_shulker_box', false]; if (/^(leather|wolf)_/.test(item)) return ['clean_armor', false];
  return [/^(water|lava|powder_snow)_bucket$/.test(item) ? 'fill_cauldron' : 'use_cauldron', true];
}

type Legs = { swimming: boolean, eyes: boolean, wet: boolean, climbing: boolean, onGround: boolean, sprinting: boolean, sneaking: boolean, gliding: boolean };
/** ServerPlayer.checkMovementStatistics: сколько прошёл за тик и как */
export function strode(w: Legs, dx: number, dy: number, dz: number): [string, number] | null {
  const all = Math.round(Math.hypot(dx, dy, dz) * 100), flat = Math.round(Math.hypot(dx, dz) * 100);
  if (w.swimming) return ['swim_one_cm', all]; if (w.eyes) return ['walk_under_water_one_cm', all]; if (w.wet) return ['walk_on_water_one_cm', flat];
  if (w.climbing) return dy > 0 ? ['climb_one_cm', Math.round(dy * 100)] : null;
  if (w.onGround) return [w.sprinting ? 'sprint_one_cm' : w.sneaking ? 'crouch_one_cm' : 'walk_one_cm', flat];
  return w.gliding ? ['aviate_one_cm', all] : flat > 25 ? ['fly_one_cm', flat] : null;
}
/** checkRidingStatistics: на чём едет; null — не считается */
export function rode(type: string): string | null {
  return /minecart$/.test(type) ? 'minecart_one_cm' : /(_boat|_raft)$/.test(type) ? 'boat_one_cm' : type === 'pig' ? 'pig_one_cm' : /^(horse|donkey|mule|skeleton_horse|zombie_horse|llama|trader_llama|camel|camel_husk)$/.test(type) ? 'horse_one_cm'
    : type === 'strider' ? 'strider_one_cm' : type === 'happy_ghast' ? 'happy_ghast_one_cm' : /nautilus$/.test(type) ? 'nautilus_one_cm' : null;
}
