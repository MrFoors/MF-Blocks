// Предмет в руке: что он умеет. Каждый предмет — в своём файле, список — items.ts. Нажатия, палец и удар разбирает walk.ts («Прогулка»),
// тап и мышь редактора — input.ts; здесь — общее: крючки, кто держит, что в руках
import type { Vector3 } from 'three';
import * as mc from '../../core/assets/mc.ts';
import type { Walker } from '../../core/player/physics.ts';
import { OFFHAND } from '../../core/player/inventory.ts';
import type { Use } from '../../render/player.ts';
import { used } from '../../editor/tools.ts';
import { nameOf, own, pinv, spend, toBar } from '../inv.ts';
import { st } from '../state.ts';

/** куда попал луч: key — блок (нет — пол сцены) */
export type Hit = { key?: string, pos: Vector3, normal: number[], dist: number };
export type Item = {
  // ─── один раз нажал ───
  /** ПКМ по блоку раньше, чем блок нажмётся сам (огниво по TNT); true — сработал */ block?: (h: Hit, s: string) => boolean,
  /** ПКМ, когда блок не нажался; h — блок под взглядом; false — не моё, пусть ставится как блок */ use?: (h: Hit | null, s: string | null) => unknown,
  /** «поставить» — тап в редакторе и ПКМ в прогулке, если нет use */ place?: (h: Hit) => void, /** луч «поставить» задевает воду и лаву; source — только источники и только в редакторе (в прогулке — свой use) */ wet?: true | 'source',
  /** не повторять, пока ПКМ зажата */ once?: boolean,
  // ─── держит ───
  /** целится: блок только нажимается рукой, иначе сразу hold */ aims?: boolean, /** начал держать; false — нечего */ hold?: (off: boolean) => boolean, /** работает и из левой руки */ off?: boolean,
  /** с телефона — держать палец на экране */ touch?: boolean, /** короткий тап (блок не нажался) */ tap?: () => void, /** уже готов: держать не надо, только тап */ ready?: () => boolean,
  /** отпустил; бросил (касание прервалось — без выстрела) */ release?: () => void, cancel?: () => void,
  /** чем занята рука — для показа и скорости ходьбы */ using?: () => Use, /** раз в тик прогулки */ tick?: (u: Use) => void,
  /** удар вместо обычного (копьё — укол): урон */ thrust?: (dmg: number) => void, /** вышел из прогулки */ leave?: () => void,
};
/** игрок прогулки: ставит walk.ts; at — доля тика, view — вид (0 — от первого лица) */
export const me: { w: Walker | null, /** блок под взглядом, до которого достаёт */ seen: () => Hit | null, view: number, at: () => number, /** точка появления: x, z */ spawn: () => number[], /** сменить её: место и поворот */ setSpawn: (p: number[]) => void, /** слезть, если едет */ alight: () => void, /** едет ли */ riding: () => boolean, /** спросить текст, не выходя из «Прогулки» */ ask: (q: string) => string | undefined } = { w: null, seen: () => null, view: 0, at: () => 0, spawn: () => [0, 0], setSpawn: () => { }, alight: () => { }, riding: () => false, ask: () => undefined };
export const held = () => mc.baseOf(st.cur ?? ''), offHeld = () => { const it = pinv.items[OFFHAND]; return it ? nameOf(it) : null; };
/** сколько тиков прошло (с долями) */
export const since = (from: number) => (performance.now() - from) / 50;
/** откуда и куда целится — для ядра. Поворот — в градусах, как в игре (камера: −pitch, 180 − yaw) */
export const aimed = (w: Walker) => ({ pos: [w.x + .5, w.y + .5, w.z + .5], eye: w.eye, yaw: w.yaw, pitch: w.pitch });
export const moved = (w: Walker) => [w.x - w.px, w.y - w.py, w.z - w.pz];
/** какой стрелой стрелять (Player.getProjectile): из левой руки, иначе первая по порядку; нет — творческому обычная, в выживании — null; take — потратить */
export const arrow = (take: boolean): { id: string, count: number, components?: unknown } | null => { const i = pinv.find(n => /(^|_)arrow$/.test(n)); if (i < 0) return own.survival ? null : { id: 'minecraft:arrow', count: 1 }; const it = { ...pinv.items[i]!, count: 1 }; if (take && own.survival) { pinv.shrink(i); toBar(); } return it; };
/** поставил предмет из руки: в недавние; в выживании он тратится (от ведра остаётся ведро) */
export const usedUp = () => { used(st.cur); spend(/_bucket$/.test(held()) && held() !== 'milk_bucket' ? 'bucket' : undefined); };
