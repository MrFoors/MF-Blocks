// Статистика одиночного мира: счётчики лежат в записи мира. Правила и названия — core/player/stats.ts, окно — ui/stats.ts. О мобах сообщает ядро теми же событиями, что и достижениям (fact)
import type { Facts } from '../core/player/feats.ts';
import { bare, type It } from '../core/player/inventory.ts';
import { Stats, opened, rode, strode } from '../core/player/stats.ts';
import type { Walker } from '../core/player/physics.ts';
import { GEAR } from '../core/world/gen/items.ts';
import { SOLO, store } from './state.ts';

const KEY = 'mfb-stats'; let now = new Stats(), whose = '', stale = false;
/** мир сменился — и счётчики другие */
export function stats() {
  const id = SOLO?.id ?? ''; if (id === whose) return now; whose = id; stale = false; let n = {}; try { n = JSON.parse(store.get(KEY) || '{}'); } catch { /* запись испорчена — сначала */ } return now = new Stats(n);
}
export const saveStats = () => { if (!stale || SOLO?.id !== whose) return; stale = false; store.set(KEY, JSON.stringify(now.n)); };
/** игрок в мире: от входа до выхода */ let live = false;
const add = (k: string, n = 1) => { if (!SOLO || !live) return; stats().add(k, n); stale = true; };
/** общий счётчик */ export const stat = (k: string, n = 1) => add('custom:' + k, n);
/** вещь: used, broken, crafted, picked_up, dropped */ export const item = (kind: string, it: { id: string } | null | undefined, n = 1) => { if (it) add(`${kind}:${bare(it.id)}`, n); };
/** урон — в десятых */ const tenths = (k: string, v: number) => stat(k, Math.round(v * 10));
/** открыл окно блока; наблюдатель только смотрит — не в счёт */ export const look = (block: string) => { const k = spy ? null : opened(block); if (k) stat(k); }; let spy = false;
/** сломал блок в выживании: вещью, что его берёт, — в зачёт; инструментом — он использован */
export function dug(s: string, tool: It | null, fit: boolean, isTool: boolean) { if (isTool) item('used', tool); if (fit) add('mined:' + bare(s).split('[')[0]); }
/** выбросил из рук */ export const threw = (it: { id: string, count: number }) => { item('dropped', it, it.count); stat('drop'); };

export const hurts = { taken: (v: number) => tenths('damage_taken', v), absorbed: (v: number) => tenths('damage_absorbed', v), resisted: (v: number) => tenths('damage_resisted', v), blocked: (v: number) => tenths('damage_blocked_by_shield', v) };
/** кто ударил последним и когда: getKillCredit помнит пять секунд */ let foe = '', foeAt = 0;
export const struck = (by: string) => { foe = by; foeAt = performance.now(); };
const forget = (...l: string[]) => { for (const k of l) stats().reset('custom:' + k); };
export function died() { if (foe && performance.now() - foeAt < 5000) add('killed_by:' + foe); foe = ''; stat('deaths'); if (live) forget('time_since_death', 'time_since_rest'); }

/** события для достижений, которые и тут в счёт; held — что в руке */
export function fact(t: string, f: Facts, held: It | null) {
  const fish = bare(f.item?.id ?? '');
  switch (t) {
    case 'player_killed_entity': stat('mob_kills'); if (f.own) add('killed:' + f.entity!.type); break; // добил сам — или умер в пять секунд после удара игрока
    case 'damage_dealt': tenths('damage_dealt', f.n!); if (held && GEAR[bare(held.id)]?.dm) item('used', held); break;
    case 'damage_resisted': tenths('damage_dealt_resisted', f.n!); break;
    case 'bred_animals': stat('animals_bred'); break; case 'target_hit': stat('target_hit'); break; case 'enchanted_item': stat('enchant_item'); break; case 'talked_to_villager': stat('talked_to_villager'); break;
    case 'raid_omen': stat('raid_trigger'); break; case 'hero_of_the_village': stat('raid_win'); break;
    case 'fishing_rod_hooked': if (f.n && /^(cod|salmon|tropical_fish|pufferfish)$/.test(fish)) stat('fish_caught'); break;
    case 'villager_trade': stat('traded_with_villager'); item('crafted', f.item, f.item?.count); break;
    case 'slept_in_bed': stat(f.name === 'straw_bed' ? 'sleep_in_straw_bed' : 'sleep_in_bed'); if (live) forget('time_since_rest'); break;
    case 'consume_item': case 'used_totem': case 'shot_crossbow': case 'item_durability_changed': item('used', f.item); break;
  }
}

let was = [0, 0, 0], ticks = 0, seat = false;
/** каждый тик игрока; ride — на чём едет */
export function statTick(w: Walker, ride?: string, asleep = false) {
  if (!SOLO) return; if (!live) { live = true; was = [w.x, w.y, w.z]; seat = !!ride; }
  spy = w.ghost; const dead = !!w.life?.dead; stat('play_time'); stat('total_world_time'); if (!dead) stat('time_since_death'); if (w.sneaking) stat('sneak_time'); if (!asleep) stat('time_since_rest');
  const at = [w.x, w.y, w.z]; if (seat !== !!ride || asleep) { seat = !!ride; was = at; return; } // сел, слез — не путь
  const [dx, dy, dz] = ride ? at.map((v, i) => v - was[i]) : [w.x - w.px, w.y - w.py, w.z - w.pz]; was = at;
  if (ride) { const k = rode(ride); if (k) stat(k, Math.round(Math.hypot(dx, dy, dz) * 100)); }
  else { const s = strode({ swimming: w.swimming, eyes: w.eyeInWater(), wet: w.wet >= 0, climbing: w.climbing && !w.flying, onGround: w.onGround, sprinting: w.sprinting, sneaking: w.sneaking, gliding: w.gliding }, dx, dy, dz); if (s) stat(...s); }
  if (++ticks % 600 === 0) saveStats();
}
/** мир стоял на паузе: часы мира в счётчике идут (IntegratedServer) */ export const stood = (ms: number) => stat('total_world_time', Math.round(ms / 50));
/** вышел из мира */ export function statEnd() { if (!live) return; stat('leave_game'); saveStats(); live = false; }
