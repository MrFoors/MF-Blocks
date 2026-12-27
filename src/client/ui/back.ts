import '../../editor/stream.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { closeOwn, ownEl } from './ownwin.ts';
import { SOLO, st } from '../state.ts';
import { $ } from '../text.ts';
import { closeInv, inv } from './inventory.ts';
import { bookBack } from './book.ts';
import { closeContainer, cont } from './container.ts';
import { chatEl, closeChat } from './chat.ts';
import { closeTools, menu, toolsEl } from '../../editor/tools.ts';
import { closePick, editImg, imgEdit, pick } from '../../editor/images.ts';
import { endHolo, holo, showSel } from '../../editor/selection.ts';
import { leave, walker } from '../walk.ts';
import { closePause, openPause, pauseEl, setBack } from './pause.ts';
import { DESK } from '../../render/scene.ts';

// ─── КНОПКА «НАЗАД» (Android, браузер) ───────────────────────────────────
// В истории браузера лежат записи-«сторожа» (до пяти): «Назад» снимает одну, и мы сами решаем, что делать, —
// закрываем верхнее окно (раздел настроек → список разделов → закрыть настройки; инвентарь, меню, проекты…, прогулку).
// Закрывать нечего (чистый редактор или прогулка) — молча (надпись убрана по просьбе пользователя 2026-12-22) уходим на саму страницу: второе «Назад» подряд — выход самим браузером,
// а первое же касание ставит сторожей заново.
// Сторожей кладём только при касании или клавише: запись, добавленную без действия человека, Chrome при «Назад» пропускает
// (защита от сайтов, не дающих уйти) — раньше сторож ставился сразу после «Назад», и быстрое двойное «Назад» в настройках закрывало приложение
const shown = (id: string) => !$(id).hidden;
function closeTop(): boolean {
  if (bookBack()) return true; // книга рецептов вместо окна
  if (!chatEl.hidden) { closeChat(); return true; }
  if (!ownEl.hidden) { closeOwn(); return true; }
  if (!cont.hidden) { closeContainer(); return true; } // сундук, печь…
  if (!inv.hidden) { closeInv(); return true; }
  if (shown('set')) { // раздел — к списку разделов; список (или ресурспаки верхнего уровня) — закрыть
    setBack(); return true; }
  if (!pauseEl.hidden) { closePause(); return true; }
  if (shown('solo')) { if (!SOLO) $('solo').hidden = true; return !SOLO; } // в одиночном мире под этим окном ничего нет — «Назад» закрывает приложение
  for (const id of ['tpl', 'proj']) if (shown(id)) { $(id).hidden = true; return true; }
  if (shown('gen')) return true; // мир строится — назад некуда, ждём
  if (pick.classList.contains('open')) { closePick(); return true; }
  if (toolsEl.classList.contains('open')) { closeTools(); return true; }
  if (!menu.hidden) { menu.hidden = true; return true; }
  if (shown('stList')) { $('stList').hidden = true; return true; } // список построек
  if (shown('cutW')) { $('cutW').hidden = true; return true; }
  if (imgEdit) { editImg(null); return true; }
  if (holo) { endHolo(); return true; }
  if (st.sel) { st.sel = null; showSel(); return true; }
  if (walker && DESK.matches) { openPause(); return true; } // на телефоне меню открывает своя кнопка, а «Назад» дважды — выход (решено пользователем 2026-12-22)
  return false;
}
const MAX = 5; // окон друг над другом без касаний между «Назад» больше не бывает
let depth = history.state?.mfb ?? 0, quiet = false; // номер текущей записи-сторожа (0 — сама страница)
function topUp() { leave.ok = false; while (depth < MAX) history.pushState({ mfb: ++depth }, '', location.href); }
for (const ev of ['pointerdown', 'pointerup', 'keydown']) addEventListener(ev, topUp, true); // в этих событиях браузер считает запись делом человека
function back() { if (closeTop()) return; leave.ok = true; if (depth) { quiet = true; history.go(-depth); } } // закрывать нечего — следующее «Назад» выход
addEventListener('popstate', e => { depth = e.state?.mfb ?? 0; if (quiet) { quiet = false; return; } back(); });
