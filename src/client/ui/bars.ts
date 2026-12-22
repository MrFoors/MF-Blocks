// ─── ПОЛОСЫ ANDROID ПОВЕРХ ПРИЛОЖЕНИЯ ────────────────────────────────────
// Приложение на весь экран: опустил шторку — Android ненадолго показывает верхнюю полосу и полоску жестов, и Chrome сжимает страницу между ними:
// всё прыгает. Управлять полосами страница не может, но может не сжиматься: держим прежнюю высоту и сдвигаем всё вверх на высоту верхней полосы —
// картинка стоит на месте, полосы ложатся поверх. Подключается раньше всех (main.ts): остальной код видит прежний innerHeight и не получает resize.
/** сколько из «съеденной» высоты d (CSS px) снизу: полоска жестов — 16, три кнопки — 48; остальное — верхняя полоса. null — это не полосы (клавиатура, поворот) */
export const bottomBar = (d: number): number | null => d <= 0 || d > 100 ? null : d > 70 ? 48 : Math.min(d, 16);

if (matchMedia('(display-mode: fullscreen)').matches) {
  const real = Object.getOwnPropertyDescriptor(window, 'innerHeight')!.get!.bind(window) as () => number, B = document.body.style;
  let w = innerWidth, full = real(), on = false, timer = 0;
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => on ? full : real() });
  const free = () => { on = false; clearTimeout(timer); B.transform = B.height = ''; };
  // полосы так и остались (10 с после возврата в приложение) — значит, надолго: тогда честно вписываемся
  const wait = () => { clearTimeout(timer); timer = window.setTimeout(() => { if (!on) return; if (!document.hasFocus()) return wait(); free(); full = real(); dispatchEvent(new Event('resize')); }, 10000); };
  addEventListener('resize', e => {
    const h = real(), typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '') || (document.activeElement as HTMLElement)?.isContentEditable;
    const b = innerWidth === w && !typing ? bottomBar(full - h) : null;
    if (b !== null) { on = true; B.height = full + 'px'; B.transform = `translateY(${b - (full - h)}px)`; /* transform: все position: fixed теперь считаются от body */ wait(); return e.stopImmediatePropagation(); }
    const back = on && innerWidth === w && h === full; free(); w = innerWidth; full = h; if (back) e.stopImmediatePropagation(); // вернулось как было — перестраивать нечего
  });
}
