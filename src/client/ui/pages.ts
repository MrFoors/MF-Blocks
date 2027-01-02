// ─── КНИГА С ПЕРОМ И ПОДПИСАННАЯ ─────────────────────────────────────────
// Окна BookEditScreen, BookSignScreen, BookViewScreen: лист 192×192, 14 строк по 114 точек. Правила — core/world/pages.ts. Живёт в слое окон контейнеров (#cont), как табличка (sign.ts).
// Закрыл как угодно — написанное сохранено (в игре Esc теряет правку; на телефоне «назад» нажимают случайно).
// ponytail: строки переносит браузер — длинное слово в редком случае ляжет не так, как в игре; ссылки и команды в тексте не нажимаются
import { cap } from './scale.ts';
import * as mc from '../../core/assets/mc.ts';
import type { It } from '../../core/player/inventory.ts';
import { CHARS, PAGES, TITLE, pagesOf, sign, textOf, write } from '../../core/world/pages.ts';
import { runs, type Line } from '../../core/world/sign.ts';
import { NAMED } from '../../render/signs.ts';
import { gfx } from '../../render/scene.ts';
import { fromName, give, pinv, spend, toBar } from '../inv.ts';
import { sound } from '../sound.ts';
import { look } from '../stats.ts';
import { st, store } from '../state.ts';
import { beEdit, sendPage, world } from '../../editor/edit.ts';
import { beListeners, cellListeners, getBe, setBe } from '../../core/world/bes.ts';
import { cbox, cont, guest } from './container.ts';
import { G } from './hotbar.ts';
import { L } from './slots.ts';

const W = 200, H = 216, X = (W - 192) / 2, LINES = 14;
let open: { /** слот книги с пером; −1 — только читать */ slot: number, pages: Line[], at: number, title: string, /** окно подписи */ signs: boolean, /** клетка кафедры */ desk?: string } | null = null;
const area = () => cbox.querySelector<HTMLTextAreaElement>('#bookT'), esc = (s: string) => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const btn = (id: string, x: number, w: number, text: string) => `<button class="mcBtn" id="${id}" style="left:${x}px;width:${w}px;--b:url('${G('sprites/widget/button')}');--h:url('${G('sprites/widget/button_highlighted')}')">${text}</button>`;
const label = (y: number, html: string, x = 36, w = 114, more = '') => `<div class="bookL" style="left:${X + x}px;top:${y}px;width:${w}px;${more}">${html}</div>`;

/** открыть книгу: из руки (slot) — книга с пером пишется; без слота — только читать (кафедра в клетке desk) */
function openPages(it: It, slot = -1, at = 0, desk?: string) {
  if (!cont.hidden) return; document.exitPointerLock?.(); const edits = slot >= 0 && /writable_book$/.test(it.id), pages: Line[] = pagesOf(it);
  open = { slot: edits ? slot : -1, pages: edits ? pages.map(textOf) : pages, at: Math.min(at, Math.max(0, pages.length - 1)), title: '', signs: false, desk }; if (edits && !open.pages.length) open.pages.push(''); cont.hidden = false; draw(); layout();
}
export const handBook = () => { const it = pinv.items[st.slot]; if (it) openPages(it, st.slot); };
function draw() {
  const o = open!, n = o.pages.length, edits = o.slot >= 0, bg = `<img class="px" src="${G('book')}" alt="" style="position:absolute;left:${X}px;top:0;width:192px;height:192px;object-fit:none;object-position:0 0">`;
  if (o.signs) {
    cbox.innerHTML = bg + label(32, L('book.editTitle', 'Enter Book Title:'), 36, 114, 'text-align:center') + `<input type="search" class="bookL" id="bookN" maxlength="${TITLE}" autocomplete="off" autocapitalize="off" spellcheck="false" style="left:${X + 36}px;top:46px;width:114px;height:11px;text-align:center" value="${esc(o.title)}">`
      + label(58, esc(L('book.byAuthor', 'by %1$s').replace(/%(1\$)?s/, author())), 36, 114, 'text-align:center;color:#555') + label(80, L('book.finalizeWarning', '')) + btn('bookSign', 0, 98, L('book.finalizeButton', 'Sign and Close')) + btn('bookBack', 102, 98, L('gui.cancel', 'Cancel'));
    const e = cbox.querySelector<HTMLInputElement>('#bookN')!, ok = cbox.querySelector<HTMLButtonElement>('#bookSign')!, say = () => { o.title = e.value; ok.disabled = !e.value.trim(); }; e.addEventListener('input', say); say(); e.focus({ preventScroll: true }); return;
  }
  const page = o.pages[o.at], html = edits ? '' : runs(page, k => (mc.NAMES as Record<string, string>)[k] ?? k).map(r => `<span style="${r.color ? `color:${NAMED[r.color] != null ? '#' + NAMED[r.color].toString(16).padStart(6, '0') : /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#000'};` : ''}${r.bold ? 'font-weight:bold;' : ''}${r.italic ? 'font-style:italic;' : ''}${r.underlined || r.strikethrough ? `text-decoration:${r.underlined ? 'underline' : ''} ${r.strikethrough ? 'line-through' : ''}` : ''}">${esc(r.text)}</span>`).join('');
  const turn = (id: string, x: number, f: string) => `<button class="bookGo" id="${id}" aria-label="${L('book.page_button.' + (f === 'forward' ? 'next' : 'previous'), '')}" style="left:${X + x - 6}px;--b:url('${G('sprites/widget/page_' + f)}');--h:url('${G('sprites/widget/page_' + f + '_highlighted')}')"></button>`;
  cbox.innerHTML = bg + label(14, L('book.pageIndicator', 'Page %1$s of %2$s').replace(/%1\$s/, String(o.at + 1)).replace(/%2\$s/, String(Math.max(1, n))), 0, 148, 'text-align:right')
    + (edits ? `<textarea class="bookL" id="bookT" maxlength="${CHARS}" autocomplete="off" spellcheck="false" style="left:${X + 36}px;top:28px;width:115px;height:${LINES * 9}px"></textarea>` : label(28, html, 36, 115, `height:${LINES * 9}px;overflow:hidden`))
    + (o.at > 0 ? turn('bookPrev', 43, 'backward') : '') + (o.at < (edits ? PAGES : n) - 1 ? turn('bookNext', 116, 'forward') : '')
    + (edits ? btn('bookToSign', 0, 98, L('book.signButton', 'Sign')) + btn('bookOk', 102, 98, L('gui.done', 'Done')) : o.desk ? btn('bookOk', 0, 98, L('gui.done', 'Done')) + btn('bookTake', 102, 98, L('lectern.take_book', 'Take Book')) : btn('bookOk', 0, 200, L('gui.done', 'Done')));
  const e = area(); if (!e) return; let was = e.value = String(page ?? ''); const fits = () => e.scrollHeight <= LINES * 9 + 1;
  const put = () => { if (!fits()) { const p = Math.max(0, (e.selectionStart ?? 1) - (e.value.length - was.length)); e.value = was; e.setSelectionRange(p, p); } was = e.value; o.pages[o.at] = was; }; // MultiLineEditBox.setLineLimit: пятнадцатая строка не вводится
  e.addEventListener('input', ev => { if (!(ev as InputEvent).isComposing) put(); layout(); }); e.addEventListener('compositionend', put); for (const t of ['focus', 'click', 'keyup']) e.addEventListener(t, () => layout());
}
const author = () => store.get('mfb-skin-nick') || 'Player';
function turn(d: number) { const o = open!, n = o.pages.length; if (o.at + d < 0 || o.at + d >= (o.slot >= 0 ? PAGES : n)) return; o.at += d; if (o.at >= n) o.pages.push(''); if (o.desk) sendPage(o.desk, o.at); /* звук — от кафедры, его слышат все */ else sound('item.book.page_turn'); const typing = document.activeElement === area(); draw(); if (typing) area()?.focus({ preventScroll: true }); layout(); }
function close(signed = false) {
  const o = open; if (!o) return; open = null; cont.hidden = true; cbox.innerHTML = ''; const it = pinv.items[o.slot]; if (o.slot < 0 || !it || !/writable_book$/.test(it.id)) return;
  pinv.items[o.slot] = signed ? sign(it, o.pages as string[], o.title, author()) : write(it, o.pages as string[]); toBar();
}
// ─── КАФЕДРА (LecternBlock, LecternScreen) ───
type Desk = { Page?: number, Book?: It };
const desk = (k: string) => getBe(k) as Desk | undefined;
/** книгу на кафедру или с неё: с первой страницы */
function shelve(k: string, it: It | null) { const was = desk(k), { Book: _, Page: __, ...rest } = was ?? {}, now = it ? { ...rest, Book: { ...it, count: 1 }, Page: 0 } : Object.keys(rest).length ? rest : null; beEdit(k, (was ?? null) as never, now as never); setBe(k, now as never); }
/** нажал на кафедру: книга лежит — читать, в руке книга — положить; false — ничего */
export function deskUse(k: string) {
  const s = world.get(k) ?? ''; if (/has_book=true/.test(s)) { const d = desk(k); if (d?.Book) look(s); if (d?.Book) openPages(d.Book, -1, d.Page ?? 0, k); return true; }
  const c = st.cur ? fromName(st.cur) : null, it = pinv.items[st.slot] ?? c; if (!it || !/^minecraft:(writable|written)_book$/.test(it.id)) return false; shelve(k, it); spend(undefined, 1, undefined, true); return true;
}
/** книгу убрали или перелистнули — окно следом */
beListeners.add(k => { if (open?.desk !== k) return; const d = desk(k); if (!d?.Book) close(); else if ((d.Page ?? 0) !== open.at && d.Page! < open.pages.length) { open.at = d.Page ?? 0; draw(); layout(); } });
cellListeners.add(() => { if (open?.desk && !/^minecraft:lectern\[.*has_book=true/.test(world.get(open.desk) ?? '')) close(); });
const more = guest.close; guest.close = () => { more(); close(); };
cbox.addEventListener('click', e => {
  if (!open) return; const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; if (b.id === 'bookPrev') return turn(-1); if (b.id === 'bookNext') return turn(1);
  sound('ui.button.click', .25); if (b.id === 'bookOk') close(); else if (b.id === 'bookTake') { const k = open.desk!, it = desk(k)?.Book; close(); if (it) { shelve(k, null); give({ ...it, count: 1 }); } } else if (b.id === 'bookSign') close(true); else { open.signs = b.id === 'bookToSign'; draw(); layout(); }
});
/** на весь экран; клавиатура телефона закрыла низ — крупно, и строка с курсором посередине */
function layout() {
  const v = visualViewport, vw = v?.width ?? innerWidth, vh = v?.height ?? innerHeight, e = area(), tight = vh < H * 1.4 && (e && document.activeElement === e || open?.signs);
  let S = Math.min((vw - 12) / W, (vh - 8) / H); if (tight) S = Math.min(1.8, (vw - 12) / W); else S = cap(Math.min(S, 5));
  let top = Math.max(4, (vh - H * S) / 2); if (tight) top = Math.max(vh - H * S - 4, Math.min(4, vh / 2 - (open!.signs ? 50 : 32 + caretRow(e!) * 9) * S));
  Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: Math.round((v?.offsetLeft ?? 0) + (vw - W * S) / 2) + 'px', top: Math.round((v?.offsetTop ?? 0) + top) + 'px' });
}
/** на какой строке курсор: тот же текст до него — в невидимом листе */
function caretRow(e: HTMLTextAreaElement) { const d = document.createElement('div'); d.className = 'bookL'; d.style.cssText = 'visibility:hidden;width:115px'; d.textContent = e.value.slice(0, e.selectionStart ?? 0) + '|'; cbox.append(d); const r = d.offsetHeight / 9 - 1; d.remove(); return r; }
for (const t of [window, visualViewport]) t?.addEventListener('resize', () => { if (open) layout(); });
addEventListener('keydown', e => { if (!open) return; e.stopImmediatePropagation(); if (e.isComposing) return; // все клавиши — книге
  if (e.code === 'Escape') { e.preventDefault(); if (open.signs) { open.signs = false; draw(); } else close(); } else if (e.code === 'PageUp' || e.code === 'PageDown') { e.preventDefault(); if (!open.signs) turn(e.code === 'PageUp' ? -1 : 1); }
  else if (open.signs && e.code === 'Enter' && open.title.trim()) { e.preventDefault(); close(true); } }, { capture: true });
addEventListener('keyup', e => { if (open) e.stopImmediatePropagation(); }, { capture: true });
