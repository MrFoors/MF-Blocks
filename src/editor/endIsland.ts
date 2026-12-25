// Главный остров Края в инструменте «Структура» (structures.ts): миллион блоков считает и ставит ядро (server/end.ts) — здесь коробка, ход дела и отмена
import { T, t } from '../client/text.ts';
import { coreHooks, sendIsland, world } from './edit.ts';
import { toast } from './tools.ts';
import type { Raised } from '../core/structure/raise.ts';

Object.assign(T.ru, { stEnd: 'Край', s_end_island: 'Остров Края', isWait: '%p% — отменить', isStop: 'Отменено', isDone: 'Остров готов. Дракон прилетит, когда войдёте в «Прогулку»' });
Object.assign(T.uk, { stEnd: 'Край', s_end_island: 'Острів Енду', isWait: '%p% — скасувати', isStop: 'Скасовано', isDone: 'Острів готовий. Дракон прилетить, коли увійдете в «Прогулянку»' });
Object.assign(T.en, { stEnd: 'The End', s_end_island: 'End Island', isWait: '%p% — cancel', isStop: 'Cancelled', isDone: 'The island is ready. The dragon comes when you start walking' });
export const ISLE = 'end_island';
/** сколько готово, %; null — не ставится */
export let done: number | null = null;
/** коробка-призрак: земля и столбы. Над всем, что стоит под островом (точную высоту скажет ядро) */
export function islePlan(x: number, z: number): Raised { let y = 0; for (const c of world.chunks.values()) if (Math.abs(c.x * 64 + 32 - x) < 216 && Math.abs(c.z * 64 + 32 - z) < 216) for (const l of c.layers.keys()) if (l >= y) y = l + 1;
  const b: any[] = [[x - 130, y + 10, z - 130, x + 130, y + 64, z + 130], [x - 47, y + 65, z - 47, x + 47, y + 114, z + 47]]; return { cells: [], boxes: b, lost: false, zone: { id: ISLE, seed: '', boxes: b, mobs: [] } }; }
let end: (() => void) | null = null, look = () => { };
/** ответ ядра: сколько готово; at — встал (пусто — отменён) */
function told(p: number, at?: number[]) { if (at) { done = null; toast(t(at.length ? 'isDone' : 'isStop')); end?.(); end = null; return; } const n = Math.floor(p * 100); if (n !== done) { done = n; look(); } }
coreHooks.island = told;
/** ставит; повторное нажатие — отмена */
export const isleStop = () => sendIsland(0, 0, '0', true);
export const islePut = (x: number, z: number, seed: bigint, redraw: () => void) => new Promise<void>(f => { done = 0; end = f; look = redraw; sendIsland(x, z, String(seed)); });
export const isleText = () => t('isWait').replace('%p', String(done ?? 0));
