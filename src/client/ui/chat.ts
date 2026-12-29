// Чат, как в Java (ChatScreen, ChatComponent): строки слева внизу, гаснут за 10 с; ввод — внизу во всю ширину, над клавиатурой телефона; после «/» — подсказки (CommandSuggestions).
// Команды: /tp (/teleport) x y z, /seed, в одиночном мире — ещё те, что в client/commands.ts. Открыть — кнопка вверху или T, «/» на клавиатуре; закрыть — Esc, «Назад» или нажать мимо
import * as mc from '../../core/assets/mc.ts';
import { ck } from '../../core/world/world.ts';
import { tpTo } from '../../core/player/tp.ts';
import { coreHooks, world } from '../../editor/edit.ts';
import { esc } from '../../editor/tools.ts';
import { me } from '../item/item.ts';
import { suggest } from '../../core/player/commands.ts';
import { command } from '../commands.ts';
import { SOLO } from '../state.ts';
import { $, t } from '../text.ts';

const LIFE = 10000, KEEP = 100, log = document.createElement('div'); log.id = 'chatLog'; $('walkUI').append(log);
export const chatEl = document.createElement('div'); chatEl.id = 'chat'; chatEl.hidden = true;
chatEl.innerHTML = '<div class="all"></div><div class="hints"></div><input type="search" maxlength="256" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send">'; document.body.append(chatEl);
const line = chatEl.querySelector('input')!, all = chatEl.querySelector('.all')!, hints = chatEl.querySelector<HTMLElement>('.hints')!, N = (k: string, d: string, ...v: unknown[]) => { let i = 0; return String((mc.NAMES as Record<string, string>)[k] || d).replace(/%(?:(\d)\$)?s/g, (_, n) => String(v[n ? n - 1 : i++] ?? '')); };

/** масштаб интерфейса — как у хотбара */
const fit = () => { const s = /scale\(([\d.]+)\)/.exec($('hud').style.transform)?.[1] ?? '2'; for (const e of [log, chatEl]) e.style.setProperty('--s', s); const v = visualViewport; if (v) { chatEl.style.top = v.offsetTop + 'px'; chatEl.style.height = v.height + 'px'; } };
for (const ev of ['resize', 'scroll']) visualViewport?.addEventListener(ev, () => chatEl.hidden || fit());
/** строка в чат */
export function tell(text: string, bad = false) {
  fit();  const p = document.createElement('p'); p.textContent = text; if (bad) p.className = 'bad'; all.prepend(p); while (all.children.length > KEEP) all.lastChild!.remove();
  const q = p.cloneNode(true) as HTMLElement; log.append(q); if (log.children.length > 10) log.firstChild!.remove(); setTimeout(() => { q.style.opacity = '0'; setTimeout(() => q.remove(), 1000); }, LIFE - 1000);
}
/** координаты игры: ноги (мир у нас сдвинут на полблока) */
const at = () => { const w = me.w!; return [w.x + .5, w.y + .5, w.z + .5]; };

function teleport(words: string[]) {
  const to = tpTo(words, at()); if (to === 'args') return tell(t('tpHow'), true); if (to === 'far') return tell(N('commands.teleport.invalidPosition', 'Invalid position for teleport'), true);
  const w = me.w!, go = () => { if (me.w !== w) return; coreHooks.teleport!(to); w.vy = 0; const here = () => !world.endless || world.chunks.has(ck(Math.floor(to[0]) >> 6, Math.floor(to[2]) >> 6)); if (!here()) tell(t('tpWait')); };
  if (me.riding()) { me.alight(); setTimeout(go, 300); } else go(); // слез — ядро ставит рядом с тем, на чём ехал: ждём, иначе вернёт назад
  tell(N('commands.teleport.success.location.single', 'Teleported %s to %s, %s, %s', t('chatMe'), ...to.map(v => +v.toFixed(2))));
}
function run(text: string) {
  const [cmd, ...words] = text.slice(1).trim().split(/\s+/), free = SOLO?.cmds !== false; // «Разрешить команды» выключено — команд, кроме /seed, как будто нет (Commands.hasPermission)
  if (free && /^(tp|teleport)$/i.test(cmd)) teleport(words); else if (/^seed$/i.test(cmd) && SOLO) tell(N('commands.seed.success', 'Seed: %s', '[' + SOLO.seed + ']')); else if (!(free && SOLO && command(cmd.toLowerCase(), words, tell, N))) tell(!SOLO ? t('chatNo') : N('command.unknown.command', 'Unknown or incomplete command').split('. ')[0] + (free ? '' : ' ' + t('cmdOff')), true);
}

/** подсказки: команды, а у /tp — где стоишь (их и подставляет) */
function hint() {
  const v = line.value, l = v[0] !== '/' ? [] : /^\/(tp|teleport) $/.test(v) && SOLO?.cmds !== false ? [v + at().map(n => Math.floor(n + 1e-4)).join(' ')] : SOLO ? suggest(v, SOLO.cmds !== false) : ['/seed', '/tp '].filter(c => c.startsWith(v) && c !== v);
  hints.innerHTML = l.map(c => `<button data-q="${esc(c)}">${esc(c.trim())}</button>`).join('');
}
line.oninput = hint;
export function openChat(text = '') {
  const w = me.w; if (!w || w.life?.dead || !chatEl.hidden) return; line.value = text; line.setAttribute('aria-label', t('chat'));
  chatEl.hidden = false; fit(); hint(); all.scrollTop = 0; line.focus(); document.exitPointerLock?.();
}
export function closeChat() { line.blur(); chatEl.hidden = true; }
const enter = () => { const text = line.value.trim(); closeChat(); if (!text || !me.w) return; if (text[0] === '/') run(text); else tell(`<${t('chatMe')}> ${text}`); };
const pickHint = (b: HTMLElement | null) => { if (!b) return; line.value = b.dataset.q!; hint(); line.focus(); };
hints.onpointerdown = e => e.preventDefault(); // клавиатура телефона не прячется
chatEl.onclick = e => { const b = e.target as HTMLElement; if (b.closest('[data-q]')) pickHint(b.closest('[data-q]')); else if (b === chatEl) closeChat(); };
chatEl.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); closeChat(); } if (e.key === 'Tab') { e.preventDefault(); pickHint(hints.querySelector('button')); } if (e.key === 'Enter' && e.target === line && !e.isComposing) { e.preventDefault(); enter(); } }); // клавиши игры и редактора под окном молчат
$('chatB').onclick = () => openChat();
