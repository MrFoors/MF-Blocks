// Масштаб интерфейса, как в игре (Window.calculateScale, options.guiScale): целое число точек экрана, только мельче «Авто» или равен ему, вариантов — сколько влезает.
// Отличия: «Авто» — свой, под палец, а не «всё влезает в 320×240»; самый мелкий — не точка экрана, а около одной CSS-точки: на телефоне (2,75 точки) иначе не прочесть
import { gfx } from '../../render/gfx.ts';

/** «Авто» хотбара — от него и число вариантов; avail — сколько места, wide — ширина хотбара, dpr — точек экрана в CSS-точке. Шаг — четверть точки экрана: раньше масштаб округлялся до целой, и на узком телефоне стоя хотбар выходил ×1 — крошечный */
/** land — телефон лёжа */
export function autoBar(avail: number, wide: number, h: number, land: boolean, dpr: number) {
  const want = Math.min(avail / wide, land ? Math.min(50, h * .135) / 22 : 3); // вверх, если влезает и не выше предела; телефон лёжа — не выше ~50 px: место под постройку
  return Math.max(1, Math.floor(want * dpr * 4) / 4) / dpr;
}
/** масштабы по номерам, от мелкого, в CSS-точках; последний — «Авто» */
export function levels(auto: number, dpr: number): number[] { const out: number[] = []; for (let px = Math.max(1, Math.round(dpr)); px < auto * dpr - .5; px++) out.push(px / dpr); return [...out, auto]; }
const here = () => { const dpr = devicePixelRatio || 1, land = matchMedia('(orientation:landscape) and (max-height:560px) and (pointer:coarse)').matches; /* scene.ts, LAND */ return levels(autoBar(innerWidth - (land ? 192 : 8), 182, innerHeight, land, dpr), dpr); };
/** варианты настройки: «Авто» и номера */
export const choices = (): [any, string][] => [[0, 'auto'], ...here().map((_, i): [any, string] => [i + 1, String(i + 1)])];
/** auto — сколько влезает в это окно; выбран номер — не крупнее его */
export const cap = (auto: number) => { const l = here(), n = gfx.gui ?? 0; return n > 0 && n < l.length ? Math.min(auto, l[n - 1]) : auto; };
