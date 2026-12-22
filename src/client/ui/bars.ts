// ─── ПОЛОСЫ ANDROID ПОВЕРХ ПРИЛОЖЕНИЯ ────────────────────────────────────
// Приложение на весь экран: опустил шторку — Android на пару секунд показывает верхнюю полосу и полоску жестов, и Chrome сжимает окно между ними.
// Управлять полосами страница не может, но может не сжиматься: высота body — своя (--full), а место на экране держит CSS (style.css, html.app) в том же
// кадре, что и сжатие, — раньше сдвигали из кода, и были лишние рывки. Подключается раньше всех (main.ts): остальной код видит прежний innerHeight
// и не получает resize; вырезы экрана (--sat…) тоже запоминаем — пока полосы видны, Android их обнуляет, и кнопки прыгали бы.
/** сколько из «съеденной» высоты d (CSS px) снизу: полоска жестов — 16, три кнопки — 48; остальное — верхняя полоса. null — это не полосы (клавиатура, поворот) */
export const bottomBar = (d: number): number | null => d <= 0 || d > 100 ? null : d > 70 ? 48 : Math.min(d, 16);

if (matchMedia('(display-mode: fullscreen)').matches) {
  const real = Object.getOwnPropertyDescriptor(window, 'innerHeight')!.get!.bind(window) as () => number, root = document.documentElement, set = (k: string, v: number) => root.style.setProperty(k, v + 'px');
  const probe = document.createElement('div'); probe.style.cssText = 'position:absolute;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.append(probe);
  let w = innerWidth, full = real(), on = false, timer = 0;
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => on ? full : real() });
  const insets = () => { if (on) return; const c = getComputedStyle(probe); set('--sat', parseFloat(c.paddingTop)); set('--sar', parseFloat(c.paddingRight)); set('--sab', parseFloat(c.paddingBottom)); set('--sal', parseFloat(c.paddingLeft)); };
  const fit = () => { on = false; clearTimeout(timer); w = innerWidth; full = real(); set('--full', full); insets(); for (const ms of [400, 1500]) setTimeout(insets, ms); }; // после поворота вырезы приходят чуть позже
  root.classList.add('app'); fit();
  // полосы так и остались (10 с после возврата в приложение) — значит, надолго: тогда честно вписываемся
  const wait = () => { clearTimeout(timer); timer = window.setTimeout(() => { if (!on) return; if (!document.hasFocus()) return wait(); fit(); dispatchEvent(new Event('resize')); }, 10000); };
  addEventListener('resize', e => {
    const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '') || (document.activeElement as HTMLElement)?.isContentEditable;
    if (innerWidth !== w || typing) return fit();
    const b = bottomBar(full - real());
    if (b !== null) { on = true; if (b > 16) set('--bar', b); wait(); return e.stopImmediatePropagation(); } // стоим на месте
    if (on && real() === full) { on = false; clearTimeout(timer); return e.stopImmediatePropagation(); } // вернулось как было
    fit();
  });
}
