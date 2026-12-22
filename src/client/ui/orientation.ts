import '../../editor/hold.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { $, t } from '../text.ts';
import { store } from '../state.ts';
import { DESK } from '../../render/scene.ts';
import { menu, toast, ui } from '../../editor/tools.ts';

// ─── ОРИЕНТАЦИЯ ──────────────────────────────────────────────────────────
/** открыто установленное приложение, а не вкладка браузера. Сайт (решено пользователем 2026-12-22): телефон поворачивает сам игрок, мы только
 *  подстраиваем вид — без полного экрана и без настройки поворота (во вкладке поворот даётся лишь вместе с полным экраном, а «Назад» его сбрасывает) */
export const APP = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
// вертикально — как при входе (загрузка всегда вертикальная, манифест: portrait); горизонтально — после загрузки экран ложится.
// lock() Chrome разрешает установленному приложению, а если откажет — в полноэкранном режиме (нужен тап)
export const ORI = ['portrait', 'landscape'];
export let ori = store.get('mfb-ori') === 'landscape' ? 'landscape' : 'portrait';
export let oriErr = '';
const so = () => window.screen.orientation as any, right = () => String(so()?.type ?? ori).startsWith(ori); // экран и правда повёрнут как просили (lock() иногда «успешен» без поворота)
let busy = false;
async function applyOri() {
  if (!so()?.lock || busy) return; busy = true;
  try { await Promise.race([so().lock(ori), new Promise(r => setTimeout(r, 1500))]); } catch (e: any) { oriErr = e?.name || String(e); } // lock ждёт поворота — не дольше 1.5 с
  finally { busy = false; }
}
const want = () => APP && ori === 'landscape' && !DESK.matches && !right() && $('load').hidden && !document.hidden;
// горизонтально: сразу после загрузки, при возврате из фона и вообще всегда, пока экран стоит не так — проверка раз в секунду
// (раньше — несколько попыток после загрузки, а неудачу без ошибки считали успехом: экран оставался вертикальным)
let tries = 0;
export function oriStartup() { tries = 0; if (want()) applyOri(); }
setInterval(() => { if (!want()) { tries = 0; return; } applyOri(); if (++tries === 5 && !store.get('mfb-ori-told2')) { store.set('mfb-ori-told2', '1'); toast(t('oriTap') + ' (' + oriErr + ')'); } }, 1000); // один раз скажем причину
document.addEventListener('visibilitychange', oriStartup);

// ─── ВО ВЕСЬ ЭКРАН (только телефон, решено пользователем 2026-12-22) ─────
// Установленное приложение открывается так само (манифест: display fullscreen); сайт — обычной вкладкой.
// Чуть позже касания: иначе полный экран забрал бы «разрешение» у кнопок, открывающих выбор файла
// Установленному приложению полный экран «от страницы» не включаем: «Назад» сначала выходит из него и роняет экран вертикально. Поворот ему разрешён и так;
// отказал три раза подряд — тогда всё же через полный экран
export async function goFull() {
  if (!DESK.matches && !document.fullscreenElement && tries >= 3 && want()) try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch { } // не дал — со следующего касания
  if (want()) { busy = false; applyOri(); }
}
addEventListener('pointerup', e => { if (e.pointerType === 'touch') setTimeout(goFull, 100); }, { capture: true });
/** полный экран сбросили не «Назад», а системный вопрос или выбор файла (back.ts) */
let sysAt = -1e9; export const bySystem = () => performance.now() - sysAt < 1000;
for (const k of ['confirm', 'prompt'] as const) { const f = (window as any)[k]; (window as any)[k] = (...a: any[]) => { const r = f.apply(window, a); sysAt = performance.now(); return r; }; }
addEventListener('click', e => { if ((e.target as HTMLInputElement)?.type === 'file') sysAt = performance.now(); }, { capture: true });
export function setOri(v: string) { ori = v; store.set('mfb-ori', ori); ui(); applyOri(); }
