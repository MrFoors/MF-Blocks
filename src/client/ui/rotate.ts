// ─── КРУЖОЧЕК «ПОВЕРНУТЬ» (установленное приложение на телефоне) ─────────
// Своя замена кнопке Android: та живёт в нижней панели системы, а в приложении на весь экран панели нет — и кнопки тоже.
// Повернул телефон, а экран за 0,7 с не лёг сам (автоповорот выключен) — кружок слева внизу на 5 с, как у системы; тап — экран ложится. На сайте панель есть — там кнопка системы.
// Меню и мир — разные страницы, а со страницей Android забывает и поворот: экран сам вставал стоя (заметил пользователь 2026-12-29). Выбранное помним до закрытия приложения и ставим снова
// первым делом — в index.html, раньше всего остального
// Не поворачивали — игра сама ложится на бок, как Minecraft на телефоне, а редактор — как держат телефон (просил пользователь 2027-01-02)

const HOLD = 700, SHOW = 5000;
/** как держат телефон — по силе тяжести в его осях (стоя y ≈ 9,8; левым боком вниз x ≈ 9,8); лежит на столе, наискось, вверх ногами — null */
export function held(x: number, y: number): OrientationType | null {
  if (Math.abs(x) > 7 && Math.abs(y) < 4) return x > 0 ? 'landscape-primary' : 'landscape-secondary';
  return y > 7 && Math.abs(x) < 4 ? 'portrait-primary' : null;
}
const touch = matchMedia('(pointer:coarse)').matches, app = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches, editing = () => /[?&]edit\b/.test(location.search);
/** положить экран, как нужно этой странице. Второй раз то же, что в index.html, — после перехода меню → редактор без новой страницы */
export function lay() { let turn: string | null = null; try { turn = sessionStorage.getItem('mfb-turn'); } catch { } if (touch) try { (screen.orientation as any).lock(turn || (editing() ? 'any' : 'landscape')).catch(() => { }); } catch { } }
// на сайте браузер кладёт экран только в полном экране, а его даёт только по нажатию — берём первым же. iPhone не умеет ни того, ни другого
if (touch && !app) addEventListener('click', () => { if (!editing() && !document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(lay, () => { }); }, { once: true, capture: true });
if (!matchMedia('(min-width:900px) and (pointer:fine)').matches && app && 'lock' in screen.orientation) {
  const b = document.createElement('button'); b.id = 'rotB'; b.hidden = true; b.setAttribute('aria-label', 'rotate');
  b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 15V8.5a1.5 1.5 0 0 1 1.5-1.5H15M19 9v6.5a1.5 1.5 0 0 1-1.5 1.5H9M2.5 10.5 5 8l2.5 2.5M16.5 13.5 19 16l2.5-2.5"/></svg>';
  document.body.append(b);
  let want: OrientationType | null = null, since = 0;
  addEventListener('devicemotion', e => {
    const g = e.accelerationIncludingGravity; if (g?.x == null || g.y == null) return;
    const h = held(g.x, g.y), now = performance.now(); if (h && h !== want) { want = h; since = now; }
    const t = now - since, on = !!want && want !== screen.orientation.type && t > HOLD && t < HOLD + SHOW; if (b.hidden === on) b.hidden = !on;
  });
  b.addEventListener('click', () => { b.hidden = true; since = -1e9; if (want) { try { sessionStorage.setItem('mfb-turn', want); } catch { } (screen.orientation as any).lock(want).catch(() => { }); } });
}
