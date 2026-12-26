import type { PotItem } from './pots.ts';
import type { Lamp } from './block/entity/beacon.ts';
import type { Container } from './containers.ts';
import type { Nest } from './block/entity/spawner.ts';
import type { Banner } from './banner.ts';
import type { Sign } from './sign.ts';

// ─── ДАННЫЕ БЛОКОВ (как блок-сущности в игре) ───────────────────────────
// клетка 'x,y,z' → данные: пока это содержимое расписного горшка. Меняются только через историю (edit.ts: ключи «b:x,y,z»),
// поэтому отмена работает как у блоков; блок в клетке сломали или заменили — данные пропадают тем же шагом
export type BlockData = PotItem | Container | (Container & Sign & Nest & Lamp & Banner); // горшок — { item, count }; контейнер — { Items: [{ Slot, id, count }] }
export const isPot = (d: BlockData | null | undefined): d is PotItem => !!d && typeof (d as PotItem).item === 'string';
export const bes = new Map<string, BlockData>();
/** предметы вагонеток с сундуком и воронкой: 'cart:<номер>' → { Items } (ядро присылает, когда окно открыто или вагонетка что-то взяла; в проект не сохраняются — живут в ядре) */
export const cartBes = new Map<string, BlockData>();
/** данные клетки или вагонетки ('cart:<номер>') */
export const getBe = (k: string) => k.startsWith('cart:') ? cartBes.get(k) : bes.get(k);
export const beHooks = { change: () => {} }; // save.ts: сохранить
/** кто ещё следит за данными клеток (окно контейнера) */
export const beListeners = new Set<(k: string) => void>();
export const cellListeners = new Set<() => void>(); // клетки мира поменялись (окно контейнера закрывается, если сундук сломали)
export function setBe(k: string, v: BlockData | null) { if (k.startsWith('cart:')) { if (v) cartBes.set(k, v); else cartBes.delete(k); for (const f of beListeners) f(k); return; } if (v) bes.set(k, v); else bes.delete(k); beHooks.change(); for (const f of beListeners) f(k); }
/** открыли другой мир — все данные сразу новые */
export const besLoaded = new Set<() => void>();
export function loadBes(o: Record<string, BlockData> | null | undefined) { bes.clear(); for (const [k, v] of Object.entries(o || {})) if (v && (isPot(v) ? v.count > 0 : Object.keys(v).some(f => { const x = (v as Record<string, unknown>)[f]; return !(Array.isArray(x) && !x.length); }))) bes.set(k, v); for (const f of besLoaded) f(); }
export const dumpBes = () => Object.fromEntries([...bes].filter(([k]) => !k.startsWith('cart:'))); // предметы вагонеток хранит сама вагонетка (save.ts, flushSim)
/** клетке с таким блоком данные нужны (иначе — стираются) */
export const keepsData = (state: string | null | undefined) => !!state && /^minecraft:(beacon|decorated_pot|chest|trapped_chest|(waxed_)?((exposed|weathered|oxidized)_)?copper_chest|barrel|hopper|dispenser|dropper|crafter|furnace|blast_furnace|smoker|brewing_stand|([a-z_]+_)?shulker_box|lectern|jukebox|beehive|bee_nest|spawner|(calibrated_)?sculk_sensor|sculk_shrieker|sculk_catalyst|potent_sulfur|campfire|soul_campfire|chiseled_bookshelf|[a-z_]+_shelf|[a-z_]+_sign|[a-z_]+_banner)\b/.test(state);
