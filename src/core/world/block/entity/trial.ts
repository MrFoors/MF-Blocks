// Общее у рассадника испытаний и хранилища: настройки (имя из игры или свои), таблицы вещей и что даёт ядро
import type { Dice } from '../../../entity/spawnRules.ts';
import { CONFIGS, TABLES } from '../../gen/trials.ts';
import type { Item } from './box.ts';

export const bare = (s: unknown) => String(s ?? '').replace(/^minecraft:/, '');
/** кто появится: теги моба (id, IsBaby, Size…) и снаряжение */
export type Pick = { entity: { id?: string, [k: string]: any }, equipment?: { loot_table: string, slot_drop_chances?: unknown } };
export type Config = { spawn_range?: number, total_mobs?: number, simultaneous_mobs?: number, total_mobs_added_per_player?: number, simultaneous_mobs_added_per_player?: number, ticks_between_spawn?: number,
  spawn_potentials?: { data: Pick, weight: number }[], loot_tables_to_eject?: { data: string, weight: number }[], items_to_drop_when_ominous?: string };
/** данные рассадника испытаний – как в файлах игры; своё: cooldown – сколько тиков осталось (часы мира у нас между заходами не хранятся) */
export type Trial = { normal_config?: string | Config, ominous_config?: string | Config, target_cooldown_length?: number, required_player_range?: number,
  spawn_data?: Pick, registered?: number, current_mobs?: number[], total_mobs_spawned?: number, ejecting_loot_table?: string, cooldown?: number };
/** данные хранилища; rewarded – игрок своё уже получил */
export type Vault = { config?: { loot_table?: string, activation_range?: number, deactivation_range?: number, key_item?: { id?: string, count?: number }, override_loot_table_to_display?: string }, rewarded?: number, items_to_eject?: Item[] };
export const isTrial = (s: string | null | undefined) => !!s && s.startsWith('minecraft:trial_spawner['), isVault = (s: string | null | undefined) => !!s && s.startsWith('minecraft:vault[');
export const configOf = (c: string | Config | undefined): Config => typeof c === 'string' ? CONFIGS[bare(c)] ?? {} : c ?? {};
const ready = new Map<string, any>();
/** таблица вещей; те, на которые она ссылается, — на месте имён (NestedLootTable) */
export function tableOf(name: string): any { const n = bare(name); let t = ready.get(n); if (t === undefined) { t = structuredClone(TABLES[n]) ?? null; const go = (v: any) => { if (v && typeof v === 'object') { if (v.type === 'loot_table' && typeof v.value === 'string') v.value = tableOf(v.value); for (const q of Object.values(v)) go(q); } }; go(t); ready.set(n, t); } return t; }
/** чем открывается: в игре у обычного – ключ испытаний, у зловещего – зловещий (записано в данных) */
export const keyOf = (d: Vault | undefined) => ({ id: bare(d?.config ? d.config.key_item?.id : 'trial_key') || (d?.config && 'key_item' in d.config ? '' : 'trial_key'), count: d?.config?.key_item?.count ?? 1 });

const TRIAL = ['normal_config', 'ominous_config', 'target_cooldown_length', 'required_player_range', 'spawn_data'] as const;
/** из файла или постройки: только настройки, без того, что успело случиться в чужом мире */
export function readTrial(raw: any, plain: (v: any) => any): Trial | Vault | null {
  const id = bare(raw.id ?? raw.Id); if (raw.normal_config || raw.ominous_config || id === 'trial_spawner') { const o: any = {}; for (const f of TRIAL) if (raw[f] !== undefined) { const v = plain(raw[f]); o[f] = /_(length|range)$/.test(f) ? Number(v) : v; } return Object.keys(o).length ? o : null; }
  return raw.config && (id === 'vault' || raw.config.loot_table || raw.config.key_item) ? { config: plain(raw.config) } : null;
}
export function trialNBT(d: Trial & Vault, tag: (v: any) => any[]): Record<string, any> | null {
  const o: Record<string, any> = {}; for (const f of TRIAL) if (d[f] !== undefined) o[f] = typeof d[f] === 'number' ? [3, d[f]] : tag(d[f]); if (d.config) o.config = tag(d.config); return Object.keys(o).length ? o : null;
}
/** яйцо призыва по рассаднику (overrideEntityToSpawn): другой моб в обеих настройках, счёт – с нуля */
export function setTrial(d: Trial | undefined, type: string): Trial {
  const who = (c: string | Config | undefined): Config => ({ ...configOf(c), spawn_potentials: [{ data: { entity: { id: 'minecraft:' + type } }, weight: 1 }] });
  return { ...(d?.target_cooldown_length !== undefined ? { target_cooldown_length: d.target_cooldown_length } : {}), ...(d?.required_player_range !== undefined ? { required_player_range: d.required_player_range } : {}), normal_config: who(d?.normal_config), ominous_config: who(d?.ominous_config) };
}
/** WeightedList.getRandom: число берётся, даже когда выбирать не из чего */
export function weighted<T>(l: { data: T, weight: number }[] | undefined, r: Dice): T | undefined { if (!l?.length) return undefined; let n = r.int(l.reduce((s, q) => s + q.weight, 0)); return l.find(q => (n -= q.weight) < 0)!.data; }

/** события игры (LevelEventHandler): частицы и звук – у клиента */
export type TrialEvent = 3011 | 3012 | 3013 | 3014 | 3015 | 3016 | 3017 | 3019 | 3020 | 3021;
export type TrialEnv = {
  /** случайное тика этой клетки (в сверке – лентой) */ dice: (x: number, y: number, z: number) => Dice,
  /** игрок ближе r (по клеткам); seen – ещё и виден сквозь прозрачное; any – творческий тоже считается */ here: (x: number, y: number, z: number, r: number, seen: boolean, any: boolean) => boolean,
  /** у игрока дурной знак или знак испытаний; дурной – сразу превращается (transformBadOmenIntoTrialOmen) */ omen: () => boolean,
  /** мирная сложность – мобов нет */ calm: () => boolean, clear: (from: number[], to: number[]) => boolean,
  /** таблица вещей; seed – от своего числа */ loot: (table: string, x: number, y: number, z: number, seed?: bigint) => Item[], seed: () => bigint,
  born: (who: Pick, at: number[], yaw: number) => number,
  /** моб испытания: где он (null – погиб или пропал, [] – жив, но его кусок спит) */ where: (id: number) => number[] | null, banish: (id: number) => void,
  /** над кем повесить предмет: игрок (если в круге) или один из мобов; нет никого – null */ over: (at: number[], r: number, mobs: number[], d: () => Dice) => { at: number[], h: number } | null,
  /** луч вверх (видимые формы): в какой клетке кончился */ up: (at: number[], to: number[]) => number[],
  /** предмет сорвался вниз: снаряд летит, прочее падает */ fall: (it: Item, at: number[]) => void,
  /** есть ли где стоять такому мобу: монстры – везде и на свету, животным нужна трава */ fit: (type: string, at: number[], d: Dice) => boolean,
  event: (e: TrialEvent, x: number, y: number, z: number, data: number) => void, sound: (x: number, y: number, z: number, ev: string, vol?: number, pitch?: number) => void,
  /** показать висящий предмет; ticks – сколько провисит */ hang: (at: number[], it: Item, ticks: number) => void,
  /** через сколько следующий моб – картинке внутри */ wait: (x: number, y: number, z: number, ticks: number) => void,
  /** что показывает хранилище и тянется ли оно к игроку */ show: (x: number, y: number, z: number, it: Item | null, linked: boolean) => void };
