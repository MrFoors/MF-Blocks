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
/** на ПК — ровно как в игре: самый крупный целый масштаб, при котором экран не меньше 320×240 точек интерфейса */
export function desk(w: number, h: number, dpr: number) { let s = 1; while (Math.floor(Math.round(w * dpr) / (s + 1)) >= 320 && Math.floor(Math.round(h * dpr) / (s + 1)) >= 240) s++; return Array.from({ length: s }, (_, i) => (i + 1) / dpr); }
const pc = matchMedia('(min-width:900px) and (pointer:fine)'); // как DESK в scene.ts; сюда её не взять: меню живёт без видеокарты
/** предел «Авто» для меню: на телефоне — 3, на ПК его задаёт сам масштаб */ export const most = () => pc.matches ? Infinity : 3;
const here = () => { const dpr = devicePixelRatio || 1; if (pc.matches) return desk(innerWidth, innerHeight, dpr); const land = matchMedia('(orientation:landscape) and (max-height:560px) and (pointer:coarse)').matches; /* scene.ts, LAND */ return levels(autoBar(innerWidth - (land ? 192 : 8), 182, innerHeight, land, dpr), dpr); };
/** варианты настройки: «Авто» и номера */
export const choices = (): [any, string][] => [[0, 'auto'], ...here().map((_, i): [any, string] => [i + 1, String(i + 1)])];
/** auto — сколько влезает в это окно; выбран номер — не крупнее его. На ПК и «Авто» — один масштаб на всё: раньше инвентарь раздувался во весь экран и номера не слушал (заметил пользователь 2027-01-02) */
export const cap = (auto: number) => { const l = here(), n = gfx.gui ?? 0; return n > 0 && n < l.length ? Math.min(auto, l[n - 1]) : pc.matches ? Math.min(auto, l[l.length - 1]) : auto; };
/** масштаб хотбара на телефоне, как посчитает hotbar.ts (sizeHud): редактору кнопок в меню, где самого хотбара нет */
export const hudBar = () => { const land = matchMedia('(orientation:landscape) and (max-height:560px) and (pointer:coarse)').matches; return cap(autoBar(innerWidth - (land ? 192 : 8) - 50, 182, innerHeight, land, devicePixelRatio || 1)); };
