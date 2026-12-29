// Главное меню, как в Minecraft (TitleScreen, 26.3): открывается без адреса мира. Лёгкое — ни ядра, ни земли, ни видеокарты: они поднимаются, только когда выбран мир или редактор (worlds.ts, goTo)
// Чего у нас нет — серые кнопки. Экраны меню — записи истории браузера: «Назад» на Android закрывает верхний, а с самого меню выходит из приложения
import './title.css';
import * as mc from '../core/assets/mc.ts';
import { gfx } from '../render/gfx.ts';
import { soloList, st, store } from './state.ts';
import { logo, scenery } from './titleArt.ts';
import { $, t, version } from './text.ts';
import { G, makeDark } from './ui/dark.ts';
import { loadFont } from './ui/font.ts';
import { GROUPS, ROWS, catHTML, esc, head, plain, preset, rowOf } from './ui/rows.ts';
import { dropWorld, going, goTo, makeWorld } from './worlds.ts';

const BUILD = (import.meta as any).env?.VITE_BUILD || 'разработка', N = (k: string, d: string) => (mc.NAMES as Record<string, string>)[k] || d;
const main = document.createElement('div'); main.id = 'main'; main.className = 'raw'; const bg = document.createElement('div'); bg.className = 'bg'; const face = document.createElement('div');
const worlds = $('solo'), set = $('set'); main.append(bg, face, worlds, set); document.body.append(main);
const LOGO = logo(), splash = Math.random();

// ─── КАКОЙ ЭКРАН ОТКРЫТ ──────────────────────────────────────────────────
const path = (): string[] => history.state?.ti ?? [];
/** открыть экран поверх: своя запись в истории. mfb — сколько записей снимать при уходе в мир (goTo) */
const push = (...s: string[]) => { for (const x of s) { const p = [...path(), x]; history.pushState({ ti: p, mfb: p.length }, ''); } draw(); };
const up = (n = 1) => history.go(-n);
addEventListener('popstate', () => { if (!going.on) draw(); });

// ─── ПЕЙЗАЖ ──────────────────────────────────────────────────────────────
let art: ReturnType<typeof scenery>;
function scene() {
  const c = Math.max(2, Math.round(innerHeight / 210)); main.style.setProperty('--c', String(c)); bg.style.background = art.sky;
  bg.innerHTML = (art.stars ? `<i class="stars" style="background:url(${art.stars}) 0 0/${256 * c}px ${160 * c}px"></i>` : '') + `<i class="sun" style="background:${art.sun};color:${art.sun}"></i>`
    + art.layers.map((l, i) => `<i class="ly" style="${i ? 'bottom:0' : 'top:7%'};width:calc(100% + ${l.w * c}px);height:${l.h * c}px;background:url(${l.url}) 0 0/${l.w * c}px ${l.h * c}px repeat-x;--go:${-l.w * c}px;animation-duration:${l.sec}s"></i>`).join('');
}
const theme = () => { document.documentElement.classList.toggle('light', !st.dark); art = scenery(st.dark); scene(); };

// ─── САМО МЕНЮ ───────────────────────────────────────────────────────────
function draw() {
  const p = path(), [a, b] = p; worlds.hidden = a !== 'worlds'; set.hidden = a !== 'set'; main.classList.toggle('sub', !!a);
  if (a === 'worlds') return list(), void (face.innerHTML = ''); if (a === 'set') return settings(b), void (face.innerHTML = '');
  const D = devicePixelRatio || 1, S = Math.max(1, Math.floor(Math.min(gfx.gui || 3, innerWidth / 212, innerHeight / 196) * D)) / D, H = innerHeight / S, W = innerWidth / S; // точка интерфейса — целое число точек экрана: иначе на кнопках швы
  const lw = Math.min(256, W - 20), lh = lw * 66 / 428, y0 = Math.max(lh + 20, Math.min(H / 4 + 48, H - 136)), ly = Math.max(6, Math.min(30, (y0 - lh) / 2)), row = (n: number) => y0 + n * 24;
  main.style.setProperty('--s', String(S)); main.style.setProperty('--f', String(Math.max(1.25, S * .75)));
  for (const n of ['', '_highlighted', '_disabled']) main.style.setProperty('--b' + n, `url("${G('sprites/widget/button' + n)}")`);
  const btn = (id: string, x: number, n: number, w: number, text: string) => `<button class="mcB" ${id ? `data-m="${id}"` : 'disabled'} style="left:${x}px;top:${row(n)}px;width:${w}px">${esc(text)}</button>`;
  const icon = (id: string, i: number, pic: string, text: string) => `<button class="mcB" ${id ? `data-m="${id}"` : 'disabled'} title="${esc(text)}" aria-label="${esc(text)}" style="left:${66 + i * 24}px;top:${row(3)}px;width:20px">${main.classList.contains('raw') ? '' : `<img src="${G('sprites/' + pic)}" alt="">`}</button>`;
  const lines = t('tiSpl').split('|');
  face.innerHTML = `<div class="ps"><img class="logo" src="${LOGO}" alt="MF-Blocks" style="top:${ly}px;width:${lw}px"><div class="splash" style="left:${100 + lw / 2 - 34}px;top:${ly + lh + 1}px"><b>${esc(lines[Math.floor(splash * lines.length)])}</b></div>`
    + btn('worlds', 0, 0, 200, N('menu.singleplayer', t('tiOne'))) + btn('edit', 0, 1, 200, t('tiEd')) + btn('', 0, 2, 200, N('menu.multiplayer', t('tiMulti')))
    + icon('', 0, 'friends/friends', N('gui.friends.open', 'Friends')) + icon('lang', 1, 'icon/language', N('options.language.title', 'Language')) + icon('', 2, 'icon/accessibility', N('options.accessibility.title', 'Accessibility'))
    + btn('set', 0, 4, 98, N('menu.options', t('set'))) + btn('', 102, 4, 98, N('menu.quit', t('tiQuit'))) + `</div><footer><span>MF-Blocks · ${esc(version)} · ${esc(BUILD)}</span><span>${esc(t('tiOff'))}</span></footer>`;
}
/** уходим: экран загрузки поверх меню до самой перезагрузки */
const leave = (query: string) => { $('loadT').textContent = t('loading') + version + '…'; $('load').hidden = false; $('load').style.zIndex = '50'; goTo(query); };
face.onclick = e => { const id = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m; if (!id) return;
  if (id === 'edit') leave('?edit'); else if (id === 'lang') push('set', 'gGen'); else push(id); };

// ─── МИРЫ ────────────────────────────────────────────────────────────────
function list() {
  worlds.innerHTML = `<div id="soloBox"><div class="ph"><b>${esc(N('menu.singleplayer', t('tiOne')))}</b><button data-x aria-label="close">✕</button></div>
    ${soloList().map(w => `<div class="pr" data-id="${esc(w.id)}"><div><b>${esc(w.name)}</b><small>${w.size ? `${w.size}×${w.size} · ` : ''}${new Date(w.t).toLocaleString()}</small><small class="seed">${esc(t('soloSeed'))} ${esc(w.seed)}</small></div><button class="del" aria-label="delete">🗑</button></div>`).join('') || `<p>${esc(t('soloNone'))}</p>`}
    <button data-new>＋ ${esc(t('soloNew'))}</button></div>`;
}
worlds.onclick = async e => {
  const b = e.target as HTMLElement, w = soloList().find(x => x.id === b.closest<HTMLElement>('[data-id]')?.dataset.id);
  if (b === worlds || b.closest('[data-x]')) up();
  else if (b.closest('[data-new]')) { const name = prompt(t('soloQ'), `${t('soloNew')} ${soloList().length + 1}`)?.trim(); if (!name) return; const seed = prompt(t('soloSeedQ'), ''); if (seed !== null) leave('?world=' + makeWorld(name, seed).id); }
  else if (w && b.closest('.del')) { if (confirm(t('soloDel').replace('%', w.name))) { await dropWorld(w); draw(); } }
  else if (w) leave('?world=' + w.id);
};

// ─── НАСТРОЙКИ ───────────────────────────────────────────────────────────
/** время и погода есть только у открытого мира; паки и свой скин выбирают там, где их видно */
const skip = (k: string) => /^(time|weather|pack)$/.test(k), kept = (v: unknown) => !/^(own|nick)$/.test(String(v)) || gfx.skin === v;
function settings(g?: string) {
  const box = $('setBox'), at = box.scrollTop, same = box.dataset.at === (g ?? ''); box.dataset.at = g ?? '';
  box.innerHTML = g ? head(t(g)) + `<section class="sg">${GROUPS.find(([k]) => k === g)![1].filter(k => !skip(k)).map(k => rowOf(k, plain, undefined, k === 'skin' ? kept : undefined)).join('')}</section>`
    : head(t('set')) + `<section class="cats">${GROUPS.filter(([, l]) => !l.every(skip)).map(([k]) => catHTML(k, plain, skip)).join('')}</section><small>${esc(t('tiPacks'))}</small><p class="build">${esc(BUILD)}</p>`;
  if (same) box.scrollTop = at;
}
set.onclick = async e => {
  const el = e.target as HTMLElement, b = el.closest<HTMLElement>('button'); if (el === set || b?.hasAttribute('data-x')) return up(path().length); if (!b) return;
  if (b.hasAttribute('data-back')) return up(); if (b.dataset.cat) return push(b.dataset.cat);
  if (b.dataset.pre) preset(b.dataset.pre);
  else { const [, key, opts] = ROWS[+b.dataset.r!], v = opts[+b.dataset.i!][0];
    if (key === 'theme') { st.dark = v; store.set('mfb-theme', v ? 'dark' : 'light'); if (v) await makeDark(PICS).catch(mc.noteErr); theme(); }
    else if (key === 'lang') { st.lang = v; store.set('mfb-lang', v); await mc.loadNames(v).catch(mc.noteErr); }
    else if (key === 'ver') { if (v !== version) { store.set('mfb-ver', v); location.reload(); } return; }
    else { if (key === 'skin' && v === gfx.skin) return; gfx[key] = v; } }
  store.set('mfb-gfx', JSON.stringify(gfx)); draw();
};

addEventListener('resize', () => { scene(); draw(); }); main.addEventListener('contextmenu', e => { if (!(e.target as HTMLElement).closest('.seed,input')) e.preventDefault(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && path().length && !going.on) up(); });

// щелчок кнопок — как в игре; звук скачивается один раз, при первом нажатии
let click: Promise<string | null> | null = null;
main.addEventListener('click', e => { if (!gfx.vol || !(e.target as HTMLElement).closest('button')) return;
  (click ??= mc.soundFile('random/click_stereo').then(b => b && URL.createObjectURL(new Blob([b], { type: 'audio/ogg' })), () => null)).then(u => { if (!u) return; const a = new Audio(u); a.volume = Math.min(1, gfx.vol * .25); a.play().catch(() => {}); }); }, true);

// сразу — с запасными кнопками и словами: меню не ждёт сеть. Картинки и шрифт игры — следом
const PICS = ['button', 'button_highlighted', 'button_disabled'].map(n => 'sprites/widget/' + n);
theme(); draw(); $('load').hidden = true;
mc.loadLight(version, st.lang).then(() => Promise.all([st.dark ? makeDark(PICS) : null, loadFont().catch(mc.noteErr)])).then(() => { main.classList.remove('raw'); draw(); });
