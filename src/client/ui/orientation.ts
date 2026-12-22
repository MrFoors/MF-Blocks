import '../../editor/hold.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { $, t } from '../text.ts';
import { store } from '../state.ts';
import { DESK } from '../../render/scene.ts';
import { menu, toast, ui } from '../../editor/tools.ts';

// ─── ОРИЕНТАЦИЯ ──────────────────────────────────────────────────────────
// вертикально — как при входе (загрузка всегда вертикальная, манифест: portrait); горизонтально — после загрузки экран ложится.
// lock() Chrome разрешает установленному приложению, а если откажет — в полноэкранном режиме (нужен тап)
export const ORI = ['portrait', 'landscape'];
export let ori = store.get('mfb-ori') === 'landscape' ? 'landscape' : 'portrait';
export let oriErr = '';
const so = () => window.screen.orientation as any, right = () => String(so()?.type ?? ori).startsWith(ori); // экран и правда повёрнут как просили (lock() иногда «успешен» без поворота)
let busy = false;
export async function applyOri(gesture: boolean, quiet = false) {
  if (!so()?.lock || busy) return; busy = true;
  const lock = () => Promise.race([so().lock(ori), new Promise(r => setTimeout(r, 1500))]); // lock ждёт поворота — не дольше 1.5 с
  try { await lock(); if (gesture && !right()) throw { name: 'NoRotate' }; } catch (e: any) {
    if (gesture && !document.fullscreenElement && document.documentElement.requestFullscreen) { // не дал — в полноэкранном режиме (нужен тап)
      try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions); await lock(); e = null; } catch (e2) { e = e2; } }
    if (e) { oriErr = e?.name || String(e); if (!quiet) toast(t('oriFail') + ' (' + oriErr + ')'); }
  } finally { busy = false; }
}
const want = () => ori === 'landscape' && !DESK.matches && !right() && $('load').hidden && !document.hidden;
// горизонтально: сразу после загрузки, при возврате из фона и вообще всегда, пока экран стоит не так — проверка раз в секунду
// (раньше — несколько попыток после загрузки, а неудачу без ошибки считали успехом: экран оставался вертикальным)
let tries = 0;
export function oriStartup() { tries = 0; if (want()) applyOri(false, true); }
setInterval(() => { if (!want()) { tries = 0; return; } applyOri(false, true); if (++tries === 5 && !store.get('mfb-ori-told')) { store.set('mfb-ori-told', '1'); toast(t('oriTap') + ' (' + oriErr + ')'); } }, 1000); // один раз скажем причину
document.addEventListener('visibilitychange', oriStartup);
// запасной путь — касание: полный экран Chrome даёт по отпусканию пальца (pointerup), не по нажатию
let tapAt = -1e9;
addEventListener('pointerup', () => { if (want() && performance.now() - tapAt > 3000) { tapAt = performance.now(); busy = false; applyOri(true, true); } }, { capture: true });
export function setOri(v: string) { ori = v; store.set('mfb-ori', ori); ui(); applyOri(true); }
