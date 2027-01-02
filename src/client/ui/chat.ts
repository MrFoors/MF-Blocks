// Чат, как в Java (ChatScreen, ChatComponent, CommandSuggestions): сообщения слева внизу, гаснут за 10 с; ввод — полосой внизу, над клавиатурой телефона; у команд — цвета, подсказки над словом, ошибка или что писать дальше.
// Разбор команд — core/player/brigadier.ts, дерево — core/player/commands.ts, действия — client/commands.ts. Открыть — кнопка вверху или T, «/» на клавиатуре; закрыть — Esc, «Назад» или нажать мимо
import * as mc from '../../core/assets/mc.ts';
import { Err, hints as hintsOf, parse, usage, wrong, type Hint, type Parsed } from '../../core/player/brigadier.ts';
import { tree } from '../../core/player/commands.ts';
import { esc } from '../../editor/tools.ts';
import { me } from '../item/item.ts';
import { command, done } from '../commands.ts';
import { coreHooks } from '../../editor/edit.ts';
import { rule } from '../../render/gfx.ts';
import { ray } from '../input.ts';
import { SOLO } from '../state.ts';
import { $, t } from '../text.ts';

/** сообщение живёт 10 с, последнюю гаснет; помнится 100 строк; команд между запусками — 50 (CommandHistory) */
const LIFE = 10000, KEEP = 100, PAST = 50, ROWS = 10, ROW = 12, log = document.createElement('div'); log.id = 'chatLog'; $('walkUI').append(log);
export const chatEl = document.createElement('div'); chatEl.id = 'chat'; chatEl.hidden = true;
chatEl.innerHTML = '<div class="all"></div><div class="bar"><div class="ink" aria-hidden="true"></div><input type="search" maxlength="256" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send"></div><div class="past"><button data-past="-1"><svg viewBox="0 0 7 4"><path d="M3 0h1v1h1v1h1v1h1v1H0V3h1V2h1V1h1z"/></svg></button><button data-past="1"><svg viewBox="0 0 7 4"><path d="M0 0h7v1H6v1H5v1H4v1H3V3H2V2H1V1H0z"/></svg></button></div><div class="use" hidden></div><div class="hints" role="listbox" hidden></div>'; document.body.append(chatEl);
const line = chatEl.querySelector('input')!, all = chatEl.querySelector<HTMLElement>('.all')!, ink = chatEl.querySelector<HTMLElement>('.ink')!, box = chatEl.querySelector<HTMLElement>('.hints')!, use = chatEl.querySelector<HTMLElement>('.use')!;
/** слова игры с подстановкой */
export const N = (k: string, d: string, ...v: unknown[]) => { let i = 0; return String((mc.NAMES as Record<string, string>)[k] || d).replace(/%(?:(\d)\$)?s/g, (_, n) => String(v[n ? n - 1 : i++] ?? '')); };

/** масштаб интерфейса — как у хотбара */ let S = 2;
const fit = () => { const s = /scale\(([\d.]+)\)/.exec($('hud').style.transform)?.[1] ?? '2'; S = +s; for (const e of [log, chatEl]) e.style.setProperty('--s', s); const v = visualViewport; if (v) { chatEl.style.top = v.offsetTop + 'px'; chatEl.style.height = v.height + 'px'; } };
for (const ev of ['resize', 'scroll']) visualViewport?.addEventListener(ev, () => { if (!chatEl.hidden) { fit(); draw(); } });
/** строка в чат: текст или куски [текст, вид]; own — сказал сам игрок, без метки сбоку */
export function tell(text: string | [string, string?][], bad = false, own = false) {
  fit(); const p = document.createElement('p'); for (const [s, c] of typeof text === 'string' ? [[text]] as [string, string?][] : text) { const q = document.createElement('span'); q.textContent = s; if (c) q.className = c; p.append(q); } if (bad) p.className = 'bad'; if (!own) p.classList.add('sys');
  const stay = all.scrollTop; all.prepend(p); while (all.children.length > KEEP) all.lastChild!.remove(); if (stay < 0) { all.scrollTop = stay - p.offsetHeight; all.classList.add('new'); } // листает старое — место не уезжает, полоска краснеет
  const q = p.cloneNode(true) as HTMLElement; log.append(q); if (log.children.length > ROWS) log.firstChild!.remove(); setTimeout(() => q.remove(), LIFE);
}
all.onscroll = () => { if (all.scrollTop >= 0) all.classList.remove('new'); };

/** история: что писал; номер — где стоит стрелками, buf — что было набрано до них */
const PASTKEY = 'mfb-commands', past: string[] = (() => { try { const l = JSON.parse(localStorage[PASTKEY] ?? '[]'); return Array.isArray(l) ? l.filter(s => typeof s === 'string') : []; } catch { return []; } })(); let pos = 0, buf = '';
function remember(s: string) { if (past.at(-1) !== s) past.push(s); if (past.length > KEEP) past.shift(); if (s[0] === '/') try { localStorage[PASTKEY] = JSON.stringify(past.filter(q => q[0] === '/').slice(-PAST)); } catch { /* места нет — история только до выхода */ } }
function back(d: number) { const to = Math.max(0, Math.min(past.length, pos + d)); if (to === pos) return; if (pos === past.length) buf = line.value; pos = to; put(to === past.length ? buf : past[to]); read(false); worn(); }
/** стрелки истории в строке — для телефона: у клавиатуры свои стрелки спрятаны, а при пустой строке ещё и выключены (просил пользователь 2026-12-31). Листать некуда — бледные */
const worn = () => { for (const b of chatEl.querySelectorAll<HTMLButtonElement>('[data-past]')) { const up = b.dataset.past === '-1'; b.classList.toggle('off', up ? pos === 0 : pos === past.length); b.setAttribute('aria-label', t(up ? 'chatPrev' : 'chatNext')); } };

/** что разобрано; list — подсказки, cur — выбранная, off — первая видимая, src — строка, к которой они */
/** точка, куда смотрит игрок, — если до блока достаёт */ const aimAt = () => { const h = me.seen(); return h && ray.ray.at(h.dist, h.pos.clone()).toArray().map(v => v + .5); };
let now: Parsed | null = null, list: Hint[] = [], cur = 0, off = 0, src = '', cycles = false;
const free = () => SOLO?.cmds !== false, root = () => tree(!!SOLO, free()), put = (s: string) => { line.value = s; line.setSelectionRange(s.length, s.length); };
const said = (e: Err) => N(e.key, e.def, ...e.args), spot = (e: Err) => e.around === null ? said(e) : N('command.context.parse_error', '%s at position %s: %s', said(e), e.at, e.around);
/** перечитать строку; show — сразу показать список */
function read(show = true) {
  const v = line.value, at = line.selectionStart ?? v.length; now = v[0] === '/' ? parse(root(), v) : null; list = []; cur = off = 0; cycles = false; src = v; if (now) {
    const word = v.slice(0, at).split(/\s+/).at(-1)!.toLowerCase(), begins = (h: Hint) => h.text.startsWith(word) || h.text.startsWith('minecraft:' + word); list = at >= 1 ? hintsOf(now, at, { look: aimAt, block: () => me.seen()?.key?.split(',').map(Number) ?? null, name: t('chatMe') }) : []; list = [...list.filter(begins), ...list.filter(h => !begins(h))]; }
  open = show && list.length > 0; draw();
}
/** список на экране */ let open = false;
const width = (s: string) => { const c = (pen ??= document.createElement('canvas').getContext('2d')!); c.font = getComputedStyle(line).font; return c.measureText(s).width; }; let pen: CanvasRenderingContext2D | null = null;
const COLORS = ['#55ffff', '#ffff55', '#55ff55', '#ff55ff', '#ffaa00'];
function draw() {
  const v = line.value, end = line.selectionStart === v.length && line.selectionEnd === v.length, cell = (s: string, c: string) => s && `<span style="--c:${c}">${esc(s)}</span>`; let h = '';
  if (!now) h = cell(v, '#ffffff'); else { let i = 0, n = 0; for (const s of now.steps) if (s.node.arg) { h += cell(v.slice(i, s.from), '#aaaaaa') + cell(v.slice(s.from, s.to), COLORS[n++ % 5]); i = s.to; } const r = now.r; h += r.can() ? cell(v.slice(i, r.at), '#aaaaaa') + cell(v.slice(r.at), '#ff5555') : cell(v.slice(i), '#aaaaaa'); }
  const pick = open ? list[cur] : null, whole = pick ? src.slice(0, pick.from) + pick.text : '', tail = end && whole.startsWith(v) ? whole.slice(v.length) : ''; ink.innerHTML = h + (end ? `<i${tail ? ' class="over"' : ''}>_</i>` : '') + cell(tail, '#808080'); chatEl.classList.toggle('end', end); ink.scrollLeft = line.scrollLeft;
  const room = chatEl.clientHeight || innerHeight, wide = ink.clientWidth, x = (from: number, w: number) => `${ink.offsetLeft + Math.max(0, Math.min(width(v.slice(0, from)) - line.scrollLeft, wide - w)) - S}px`;
  box.hidden = !open; if (open) { const n = rows(room); off = Math.max(0, Math.min(off, list.length - n)); if (cur < off) off = cur; if (cur >= off + n) off = cur - n + 1; const w = Math.max(...list.map(q => width(q.text))) + 2 * S; box.style.width = w + 'px'; box.style.left = x(list[0].from, w); box.className = 'hints' + (off ? ' up' : '') + (off + n < list.length ? ' down' : '');
    box.innerHTML = list.slice(off, off + n).map((q, i) => `<button role="option" tabindex="-1" data-q="${i + off}"${i + off === cur ? ' class="sel" aria-selected="true"' : ''}>${esc(q.text)}</button>`).join(''); }
  let lines: string[] = [], from = 0, bad = true; if (!open && now) { if (end && !list.length && now.errors.size) lines = [...now.errors.values()].map(spot); const u = usage(now, line.selectionStart ?? v.length); from = u.from; if (!lines.length) { lines = u.lines; bad = !lines.length; } if (!lines.length && end && now.r.can()) { const e = wrong(now); if (e) lines = [spot(e)]; } }
  use.hidden = !lines.length; use.style.setProperty('--c', bad ? '#fff' : '#aaa'); if (lines.length) { use.innerHTML = lines.map(s => `<div>${esc(s)}</div>`).join(''); const w = Math.max(...lines.map(width)) + 2 * S; use.style.left = x(from, w); }
}
/** сколько строк списка влезает над полосой: над клавиатурой лежащего телефона — меньше десяти */
const rows = (room: number) => Math.max(1, Math.min(ROWS, list.length, Math.floor(room / S / ROW - 15 / ROW)));
function accept(i = cur) { cur = i; const h = list[i]; put(src.slice(0, h.from) + h.text); now = parse(root(), line.value); cycles = true; draw(); }
const turn = (d: number) => { cur = (cur + d + list.length) % list.length; draw(); };

/** ответ команды: удачный — если не выключен (send_command_feedback) */
const reply = (s: string | [string, string?][], bad = false) => { if (bad || rule('send_command_feedback')) tell(s, bad); };
coreHooks.order = e => done(e, reply, N);
/** выполнить; ошибка — красным, и где в строке она (Commands.finishParsing) */
function run(text: string) {
  const p = parse(root(), text), e = wrong(p); if (!e) { try { command(p.steps.at(-1)!.node.run!, Object.fromEntries(p.steps.filter(s => s.node.arg).map(s => [s.node.name, s.value])), p.steps.map(s => s.node.name), reply, N); } catch (q) { if (!(q instanceof Err)) throw q; tell(said(q), true); } return; }
  tell(said(e), true); if (e.text !== undefined) { const at = Math.min(text.length, e.at) - 1, body = text.slice(1); tell([[(at > 10 ? '...' : '') + body.slice(Math.max(0, at - 10), at), 'dim'], ...at < body.length ? [[body.slice(at), 'cut']] as [string, string][] : [], [N('command.context.here', '<--[HERE]'), 'here']], true); }
  if (!free() && parse(tree(true, true), text).steps.length) tell(t('cmdOff'), true);
}
line.oninput = () => read(); line.addEventListener('scroll', () => ink.scrollLeft = line.scrollLeft);
document.addEventListener('selectionchange', () => { if (!chatEl.hidden && !open) draw(); });
export function openChat(text = '') {
  const w = me.w; if (!w || w.life?.dead || !chatEl.hidden) return; line.value = text; line.setAttribute('aria-label', t('chat')); pos = past.length; buf = ''; worn();
  chatEl.hidden = false; fit(); all.scrollTop = 0; all.classList.remove('new'); line.focus(); put(text); read(false); document.exitPointerLock?.();
}
/** F3+D */ export const clearChat = () => { all.replaceChildren(); log.replaceChildren(); };
export function closeChat() { line.blur(); chatEl.hidden = true; open = false; }
const enter = () => { const text = line.value.trim().replace(/\s+/g, ' '); closeChat(); if (!text || !me.w) return; remember(text); if (text[0] === '/') run(text); else tell(`<${t('chatMe')}> ${text}`, false, true); };
for (const e of [box, chatEl.querySelector<HTMLElement>('.past')!]) e.onpointerdown = e => e.preventDefault(); // клавиатура телефона не прячется
chatEl.onclick = e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-q]'), h = (e.target as HTMLElement).closest<HTMLElement>('[data-past]'); if (h) back(+h.dataset.past!); else if (b) accept(+b.dataset.q!); else if ((e.target as HTMLElement).classList.contains('goto')) { put('/tp @s ' + (e.target as HTMLElement).textContent!.slice(1, -1).replaceAll(',', '')); line.focus(); read(false); } else if (e.target === chatEl) closeChat(); }; // координаты из /locate — сразу командой
box.addEventListener('pointermove', e => { const i = +((e.target as HTMLElement).dataset.q ?? -1); if (e.pointerType === 'mouse' && i >= 0 && i !== cur) { cur = i; draw(); } });
{ // палец листает список подсказок
  let y = 0; box.addEventListener('pointerdown', e => { y = e.clientY; }); box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') return; const d = Math.trunc((e.clientY - y) / (ROW * S)); if (d) { y += d * ROW * S; slide(d); } }); }
const slide = (d: number) => { const n = rows(chatEl.clientHeight); off = Math.max(0, Math.min(list.length - n, off - d)); cur = Math.max(off, Math.min(off + n - 1, cur)); draw(); };
chatEl.addEventListener('wheel', e => { e.preventDefault(); const d = -Math.sign(e.deltaY); if (box.contains(e.target as Node)) slide(d); else all.scrollBy(0, -d * (e.shiftKey ? 1 : 7) * 9 * S); }, { passive: false });
chatEl.addEventListener('keydown', e => { // клавиши игры и редактора под чатом молчат
  e.stopPropagation(); if (e.isComposing) return; const k = e.key, done = () => e.preventDefault();
  if (k === 'Escape') { done(); if (open) { open = false; draw(); } else closeChat(); } else if (k === 'Tab') { done(); if (!open) { if (list.length) { open = true; draw(); } } else { if (cycles) turn(e.shiftKey ? -1 : 1); accept(); } }
  else if (k === 'ArrowUp' || k === 'ArrowDown') { done(); const d = k === 'ArrowUp' ? -1 : 1; if (open) { turn(d); cycles = false; } else back(d); } else if (k === 'PageUp' || k === 'PageDown') { done(); all.scrollBy(0, (k === 'PageUp' ? -1 : 1) * 19 * 9 * S); } else if (k === 'Enter' && e.target === line) { done(); enter(); }
});
$('chatB').onclick = () => openChat();
