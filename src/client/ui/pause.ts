// Меню паузы, как в Java (PauseScreen, 26.3): Esc на ПК, кнопка с полосками на телефоне. Мир стоит: ядро не тикает, страница не рисует кадры и молчит.
// Чего у нас нет — серые кнопки, как в игре выключенные. Места — в точках интерфейса игры
import * as mc from '../../core/assets/mc.ts';
import { exitWalk, guiS, hold, walker } from '../walk.ts';
import { flushWorld } from '../save.ts';
import { sound } from '../sound.ts';
import { onTheme, SOLO, st } from '../state.ts';
import { bench } from '../../render/scene.ts';
import { $ } from '../text.ts';
import { G } from './hotbar.ts';
import { openSet } from './settings.ts';
import { frame } from './grid.ts';

export const pauseEl = document.createElement('div'); pauseEl.id = 'pauseW'; pauseEl.hidden = true; document.body.append(pauseEl);
const N = (k: string, d: string) => (mc.NAMES as Record<string, string>)[k] || d, esc = (s: string) => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
/** окно достижений (ui/feats.ts) */ export const pauseHooks = { feats: () => { }, /** и статистики (ui/stats.ts) */ stats: () => { } };
let since = 0;
/** GridLayout: две колонки по 98, сверху 50, строка — 24; вся сетка — на четверти свободной высоты */
function draw() {
  const D = devicePixelRatio || 1, S = Math.max(1, Math.floor(Math.min(guiS(), innerWidth / 212, innerHeight / 172) * D)) / D, /* точка интерфейса — целое число точек экрана: иначе на кнопках видны швы */ { W, H, x: X } = frame(S), y0 = Math.floor(Math.max(18, (H - 166) / 4 + 50)), row = (n: number) => y0 + n * 24;
  const btn = (id: string, x: number, n: number, w: number, text: string) => `<button ${id ? `data-p="${id}"` : 'disabled'} style="left:${x}px;top:${row(n)}px;width:${w}px">${esc(text)}</button>`;
  const icon = (i: number, pic: string, text: string) => `<button disabled title="${esc(text)}" aria-label="${esc(text)}" style="left:${56 + i * 24}px;top:${row(2)}px;width:20px"><img src="${G('sprites/' + pic)}" alt=""></button>`;
  for (const n of ['', '_highlighted', '_disabled']) pauseEl.style.setProperty('--b' + n, `url("${G('sprites/widget/button' + n)}")`);
  pauseEl.style.setProperty('--s', String(S)); pauseEl.style.setProperty('--bg', `url("${G('inworld_menu_background')}")`);
  pauseEl.innerHTML = `<div class="ps" style="left:${X + (W / 2 - 102) * S}px"><h1 style="top:${Math.min(40, y0 - 14)}px">${esc(N('menu.game', 'Game Menu'))}</h1>`
    + btn('back', 0, 0, 204, N('menu.returnToGame', 'Back to Game')) + btn(SOLO ? 'feats' : '', 0, 1, 98, N('gui.advancements', 'Advancements')) + btn(SOLO ? 'stats' : '', 106, 1, 98, N('gui.stats', 'Statistics'))
    + icon(0, 'pause_menu/bug', N('menu.reportBugs', 'Report Bugs')) + icon(1, 'pause_menu/social_interactions', N('menu.sendFeedback', 'Give Feedback')) + icon(2, 'friends/friends', N('gui.friends.open', 'Friends')) + icon(3, 'pause_menu/player_reporting', N('menu.playerReporting', 'Player Reporting'))
    + btn('set', 0, 3, 98, N('menu.options', 'Options...')) + btn('world', 106, 3, 98, N('options.worldOptions.button', 'World Options...')) + btn('quit', 0, 4, 204, N('menu.returnToMenu', 'Save and Quit to Title')) + '</div>';
}
export function openPause() {
  if (!walker || walker.life?.dead || !pauseEl.hidden) return;
  pauseEl.hidden = false; since = performance.now(); hold(true); draw(); flushWorld(); if (document.pointerLockElement) document.exitPointerLock(); // сохранить — тем, на чём встали
}
// игру свернули, экран погас, вкладка другая — пауза: мобы не нападают, пока игрока нет, телефон не греется, а записано ровно то, на чём встали (в игре — pauseOnLostFocus). Раньше записи в save.ts: ему остаётся редактор
document.addEventListener('visibilitychange', () => { if (document.hidden && SOLO && !bench.on) openPause(); }, true);
onTheme(() => { if (!pauseEl.hidden) draw(); });
export function closePause() { if (pauseEl.hidden) return; $('set').hidden = true; pauseEl.hidden = true; hold(false); }
pauseEl.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-p]'); if (!b) return; sound('ui.button.click', .25);
  if (b.dataset.p === 'back') closePause(); else if (b.dataset.p === 'feats') pauseHooks.feats(); else if (b.dataset.p === 'stats') pauseHooks.stats(); else if (b.dataset.p === 'set') $('setB').click(); else if (b.dataset.p === 'world') openSet('world'); else { closePause(); exitWalk(); if (!SOLO) flushWorld(); } // одиночный мир: дальше — запись и главное меню (ui/solo.ts, toTitle)
});
pauseEl.addEventListener('contextmenu', e => e.preventDefault());
/** клавиша при паузе. Esc ещё раз — в игру; то же самое нажатие, что открыло меню, — не в счёт (браузер сначала снимает захват мыши, потом отдаёт клавишу) */
export function pauseKey(e: KeyboardEvent) {
  if (/^(Tab|Enter|Space)$/.test(e.code) || !$('set').hidden && e.code !== 'Escape') return void e.stopPropagation();
  e.stopImmediatePropagation(); if (e.code !== 'F12') e.preventDefault(); if (e.code !== 'Escape' || e.repeat || performance.now() - since < 250) return;
  if ($('set').hidden) closePause(); else setBack();
}
/** в настройках: страница — к главной, главная — закрыть */
export function setBack() { $('set').querySelector<HTMLElement>('[data-back]')?.click(); }
/** кадры ненадолго идут: поменяли настройку или размер окна (холст при этом становится пустым) */
const peek = () => { if (st.paused) st.redraw = performance.now() + 1500; };
addEventListener('resize', () => { if (!pauseEl.hidden) { draw(); peek(); } });
for (const t of ['pointerup', 'input', 'keyup']) $('set').addEventListener(t, peek);
