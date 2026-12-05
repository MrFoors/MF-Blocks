import '../modes/stream.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { st } from '../app/state.ts';
import { $, t } from '../app/text.ts';
import { closeInv, inv } from './inventory.ts';
import { closeTools, menu, toast, toolsEl } from './tools.ts';
import { closePick, editImg, imgEdit, pick } from '../modes/images.ts';
import { endHolo, holo, showSel } from './selection.ts';
import { exitWalk, walker } from '../modes/walk.ts';

// ─── КНОПКА «НАЗАД» (Android, браузер) ───────────────────────────────────
// В истории браузера всегда лежит лишняя запись-«сторож»: «Назад» снимает её, и мы сами решаем, что делать, —
// закрываем верхнее окно (раздел настроек → список разделов → закрыть настройки; инвентарь, меню, проекты…, прогулку)
// и кладём сторожа обратно. Если закрывать нечего — «Нажми ещё раз, чтобы выйти»; второе «Назад» за 2 с — выход.
const shown = (id: string) => !$(id).hidden;
function closeTop(): boolean {
  if (!inv.hidden) { closeInv(); return true; }
  if (shown('set')) { // раздел — к списку разделов; список (или ресурспаки верхнего уровня) — закрыть
    const box = $('setBox'), b = box.querySelector<HTMLElement>(box.querySelector('.cats') ? '[data-x]' : '[data-back]'); b?.click(); return true; }
  for (const id of ['tpl', 'proj']) if (shown(id)) { $(id).hidden = true; return true; }
  if (shown('gen')) return true; // мир строится — назад некуда, ждём
  if (pick.classList.contains('open')) { closePick(); return true; }
  if (toolsEl.classList.contains('open')) { closeTools(); return true; }
  if (!menu.hidden) { menu.hidden = true; return true; }
  if (shown('cutW')) { $('cutW').hidden = true; return true; }
  if (imgEdit) { editImg(null); return true; }
  if (holo) { endHolo(); return true; }
  if (st.sel) { st.sel = null; showSel(); return true; }
  if (walker) { exitWalk(); return true; }
  return false;
}
const guard = () => history.pushState({ mfb: 1 }, '', location.href);
let lastBack = 0;
addEventListener('popstate', () => {
  if (closeTop()) return guard();
  const now = performance.now();
  if (now - lastBack < 2000) return history.back(); // второй раз подряд — выходим
  lastBack = now; toast(t('backExit')); guard();
});
guard();
