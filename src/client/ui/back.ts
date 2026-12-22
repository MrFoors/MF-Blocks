import '../../editor/stream.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { closeOwn, ownEl } from './ownwin.ts';
import { st } from '../state.ts';
import { $, t } from '../text.ts';
import { closeInv, inv } from './inventory.ts';
import { closeContainer, cont } from './container.ts';
import { closeTools, menu, toast, toolsEl } from '../../editor/tools.ts';
import { closePick, editImg, imgEdit, pick } from '../../editor/images.ts';
import { endHolo, holo, showSel } from '../../editor/selection.ts';
import { exitWalk, walker } from '../walk.ts';

// ─── КНОПКА «НАЗАД» (Android, браузер) ───────────────────────────────────
// В истории браузера лежат записи-«сторожа» (до пяти): «Назад» снимает одну, и мы сами решаем, что делать, —
// закрываем верхнее окно (раздел настроек → список разделов → закрыть настройки; инвентарь, меню, проекты…, прогулку).
// Закрывать нечего (в самом редакторе) — «Нажми ещё раз, чтобы выйти»; второе «Назад» за 2 с — выход.
// Сторожей кладём только при касании или клавише: запись, добавленную без действия человека, Chrome при «Назад» пропускает
// (защита от сайтов, не дающих уйти) — раньше сторож ставился сразу после «Назад», и быстрое двойное «Назад» в настройках закрывало приложение
const shown = (id: string) => !$(id).hidden;
function closeTop(): boolean {
  if (!ownEl.hidden) { closeOwn(); return true; }
  if (!cont.hidden) { closeContainer(); return true; } // сундук, печь…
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
const MAX = 5; // окон друг над другом без касаний между «Назад» больше не бывает
let depth = history.state?.mfb ?? 0, lastBack = 0; // номер текущей записи-сторожа (0 — сама страница)
function topUp() { while (depth < MAX) history.pushState({ mfb: ++depth }, '', location.href); }
for (const ev of ['pointerdown', 'pointerup', 'keydown']) addEventListener(ev, topUp, true); // в этих событиях браузер считает запись делом человека
addEventListener('popstate', e => {
  depth = e.state?.mfb ?? 0;
  if (closeTop()) return;
  const now = performance.now();
  if (now - lastBack < 2000) return history.go(-(depth + 1)); // второй раз подряд в редакторе — выходим (мимо оставшихся сторожей)
  lastBack = now; toast(t('backExit'));
});
