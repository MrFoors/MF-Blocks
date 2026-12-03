import './stick.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { $, t } from '../app/text.ts';
import { store } from '../app/state.ts';
import { DESK } from '../app/scene.ts';
import { menu, toast, ui } from './tools.ts';

// ─── ОРИЕНТАЦИЯ ──────────────────────────────────────────────────────────
// вертикально — как при входе (загрузка всегда вертикальная, манифест: portrait); горизонтально — после загрузки экран ложится.
// lock() Chrome разрешает установленному приложению, а если откажет — в полноэкранном режиме (нужен тап)
export const ORI = ['portrait', 'landscape'];
export let ori = store.get('mfb-ori') === 'landscape' ? 'landscape' : 'portrait', oriOk = false;
export let oriErr = '';
export async function applyOri(gesture: boolean, quiet = false) {
  const so = window.screen.orientation as any; if (!so?.lock) return;
  try { await Promise.race([so.lock(ori), new Promise(r => setTimeout(r, 1500))]); oriOk = true; return; } catch (e) { // lock ждёт поворота — не дольше 1.5 с
    if (gesture && !document.fullscreenElement && document.documentElement.requestFullscreen) { // полноэкранный режим — нужен тап
      try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions); await Promise.race([so.lock(ori), new Promise(r => setTimeout(r, 1500))]); oriOk = true; return; } catch (e2) { e = e2; }
    }
    oriErr = e?.name || String(e); oriOk = false;
    if (!quiet) toast(t('oriFail') + ' (' + oriErr + ')');
  }
}
// горизонтально сразу после загрузки: Chrome иногда отказывает в первые мгновения — пробуем несколько раз, и при возврате из фона
export async function oriStartup() {
  if (ori !== 'landscape' || DESK.matches) return;
  for (const ms of [0, 250, 600, 1200, 2500]) { await new Promise(r => setTimeout(r, ms)); if (ori !== 'landscape') return; await applyOri(false, true); if (oriOk) return; }
  if (!store.get('mfb-ori-told')) { store.set('mfb-ori-told', '1'); toast(t('oriTap') + ' (' + oriErr + ')'); } // один раз скажем причину
}
export let oriTapTried = false;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { oriOk = oriTapTried = false; oriStartup(); } });
addEventListener('pointerdown', () => { if (ori === 'landscape' && !oriOk && !oriTapTried && !DESK.matches) { oriTapTried = true; applyOri(true, true); } }, { capture: true }); // запасной путь — с первого касания, в момент нажатия
$('oriB').onclick = () => { ori = ORI[(ORI.indexOf(ori) + 1) % ORI.length]; store.set('mfb-ori', ori); menu.hidden = true; ui(); applyOri(true); };
