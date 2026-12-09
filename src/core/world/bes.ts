import type { PotItem } from './pots.ts';

// ─── ДАННЫЕ БЛОКОВ (как блок-сущности в игре) ───────────────────────────
// клетка 'x,y,z' → данные: пока это содержимое расписного горшка. Меняются только через историю (edit.ts: ключи «b:x,y,z»),
// поэтому отмена работает как у блоков; блок в клетке сломали или заменили — данные пропадают тем же шагом
export type BlockData = PotItem;
export const bes = new Map<string, BlockData>();
export const beHooks = { change: () => {} }; // save.ts: сохранить
export function setBe(k: string, v: BlockData | null) { if (v) bes.set(k, v); else bes.delete(k); beHooks.change(); }
export function loadBes(o: Record<string, BlockData> | null | undefined) { bes.clear(); for (const [k, v] of Object.entries(o || {})) if (v && (v.count > 0 || (v as { Items?: unknown[] }).Items?.length)) bes.set(k, v); }
export const dumpBes = () => Object.fromEntries(bes);
/** клетке с таким блоком данные нужны (иначе — стираются) */
export const keepsData = (state: string | null | undefined) => !!state && /^minecraft:(decorated_pot|chest|trapped_chest|barrel|hopper|dispenser|dropper|crafter|furnace|blast_furnace|smoker|brewing_stand|([a-z_]+_)?shulker_box)\b/.test(state);
