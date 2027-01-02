// Главное меню, как в Minecraft (TitleScreen, 26.3): открывается без адреса мира. Лёгкое — ни ядра, ни земли, ни видеокарты: они поднимаются, только когда выбран мир или редактор (worlds.ts, goTo)
// Чего у нас нет — серые кнопки. Экраны меню — записи истории браузера: «Назад» на Android закрывает верхний, а с самого меню выходит из приложения
import { cap, most } from './ui/scale.ts';
import './title.css';
import * as mc from '../core/assets/mc.ts';
import { gfx, saveGfx, worldGfx } from '../render/gfx.ts';
import { onTheme, openHere, setTheme, soloList, st, store } from './state.ts';
import { logo, paint } from './titleArt.ts';
import { openLoading } from './loading.ts';
import { $, t, version } from './text.ts';
import { G, makeDark } from './ui/dark.ts';
import { loadFont, quickFont } from './ui/font.ts';
import { frame } from './ui/grid.ts';
import { lay } from './ui/rotate.ts';
import { dear, full, grab, halt, later, look as sizes, work, type Kind } from './offline.ts';
import { BUILD, N, PICS, drawOpts, esc, skinVars, type Host } from './ui/options.ts';
import { plain, put } from './ui/rows.ts';
import { blank, drawSaves, savesEl, type Saves } from './ui/saves.ts';
import { stage } from './music.ts';
import { advisable } from './ui/gpu.ts';
import { going, moveTo } from './worlds.ts';

const main = document.createElement('div'); main.id = 'main'; main.className = 'wait'; const bg = document.createElement('div'); bg.className = 'scn'; const face = document.createElement('div');
/** меню закрыто: на странице уже мир или редактор */ let gone = false;
const worlds = savesEl, set = $('set'), home = document.createComment(''); set.before(home); /* настройки у меню и у игры одни — вернём на место */ main.append(bg, face, worlds, set); document.body.append(main);
stage.ready = () => !main.querySelector('.got'); // пока качается игра — без музыки: сеть нужнее ей
const LOGO = logo(), splash = Math.random();

// ─── КАКОЙ ЭКРАН ОТКРЫТ ──────────────────────────────────────────────────
const path = (): string[] => history.state?.ti ?? [];
/** открыть экран поверх: своя запись в истории. mfb — сколько записей снимать при уходе в мир (goTo) */
const push = (...s: string[]) => { for (const x of s) { const p = [...path(), x]; history.pushState({ ti: p, mfb: p.length }, ''); } draw(); };
const up = (n = 1) => history.go(-n);
addEventListener('popstate', () => { if (!going.on) draw(); });

// ─── ПЕЙЗАЖ ──────────────────────────────────────────────────────────────
const scene = () => paint(bg, st.dark);
const theme = () => { document.documentElement.classList.toggle('light', !st.dark); scene(); };

// ─── САМО МЕНЮ ───────────────────────────────────────────────────────────
function draw() {
  if (gone) return; const [a] = path(); worlds.hidden = !a || a === 'set'; set.hidden = a !== 'set'; main.classList.toggle('sub', !!a);
  if (a && a !== 'set') return drawSaves(saves), void (face.innerHTML = ''); if (a === 'set') return drawOpts(host), void (face.innerHTML = '');
  const D = devicePixelRatio || 1, S = Math.max(1, Math.floor(Math.min(cap(most()), innerWidth / 212, innerHeight / 196) * D)) / D, { W, H, x } = frame(S); // точка интерфейса — целое число точек экрана: иначе на кнопках швы
  const lw = 214, lh = 33 /* картинка — 428×66: по две точки на клеточку, без дробей */, y0 = Math.floor(Math.max(lh + 20, Math.min(H / 4 + 48, H - 136))), ly = Math.floor(Math.max(6, Math.min(30, (y0 - lh) / 2))), row = (n: number) => y0 + n * 24;
  main.style.setProperty('--s', String(S)); main.style.setProperty('--f', String(Math.max(1.25, S * .75)));
  skinVars(main);
  const btn = (id: string, x: number, n: number, w: number, text: string) => `<button class="mcB" ${id ? `data-m="${id}"` : 'disabled'} style="left:${x}px;top:${row(n)}px;width:${w}px">${esc(text)}</button>`;
  const icon = (id: string, i: number, pic: string, text: string) => `<button class="mcB" ${id ? `data-m="${id}"` : 'disabled'} title="${esc(text)}" aria-label="${esc(text)}" style="left:${66 + i * 24}px;top:${row(3)}px;width:20px"><img src="${G('sprites/' + pic)}" alt="" onerror="this.remove()"></button>`;
  const lines = t('tiSpl').split('|');
  face.innerHTML = `<div class="ps" style="left:${x + (W / 2 - 100) * S}px"><img class="logo" src="${LOGO}" alt="MF-Blocks" style="top:${ly}px;width:${lw}px"><div class="splash" style="left:${100 + lw / 2 - 34}px;top:${ly + lh + 1}px"><b>${esc(lines[Math.floor(splash * lines.length)])}</b></div>`
    + btn('worlds', 0, 0, 200, N('menu.singleplayer', t('tiOne'))) + btn('edit', 0, 1, 200, t('tiEd')) + btn('', 0, 2, 200, N('menu.multiplayer', t('tiMulti')))
    + icon('', 0, 'friends/friends', N('gui.friends.open', 'Friends')) + icon('lang', 1, 'icon/language', N('options.language.title', 'Language')) + icon('', 2, 'icon/accessibility', N('options.accessibility.title', 'Accessibility'))
    + btn('set', 0, 4, 98, N('menu.options', t('set'))) + btn('quit', 102, 4, 98, N('menu.quit', t('tiQuit'))) + `<p class="say" style="top:${row(5) + 2}px" hidden></p>` + `</div><footer><span>MF-Blocks · ${esc(version)} · ${esc(BUILD)}</span><span>${esc(t('tiOff'))}</span></footer>`;
  // жёлтая надпись целиком на экране: длинная — левее, а не влезает и так — мельче
  const sp = face.querySelector<HTMLElement>('.splash')!, b = sp.firstElementChild as HTMLElement, half = b.offsetWidth / 2 * .98 + 3, k = Math.min(1, (W - 8) / 2 / half); sp.style.left = 100 + Math.min(lw / 2 - 34, W / 2 - 4 - half * k) + 'px'; b.style.scale = String(k);
}
/** закрыть приложение. Браузер разрешает это странице, только пока за ней нет других записей истории: сразу после запуска — закроется, а после захода в мир — уже нет, и тогда подсказываем жест */
function quit() { window.close(); setTimeout(() => { const p = face.querySelector<HTMLElement>('.say'); if (!p) return; p.textContent = t(matchMedia('(pointer:coarse)').matches ? 'tiBack' : 'tiTab'); p.hidden = false; setTimeout(() => { p.hidden = true; }, 5000); }, 400); }
/** ПК: нажали «Играть» — этим же нажатием берём полный экран и мышь. Мышь сразу отпускаем: пока мир грузится, она нужна, а кто отпустил её сам, тому браузер отдаст её снова без нажатия (walk.ts, lockMouse) */
function seize() {
  const r = document.documentElement; document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === r) document.exitPointerLock(); }, { once: true });
  try { (r.requestPointerLock() as unknown as Promise<void>)?.catch?.(() => { }); } catch { } if (!document.fullscreenElement) r.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => { });
}
/** уходим: экран загрузки поверх меню, и приложение — на этой же странице. Раньше страница открывалась заново, а с ней Android забывал поворот: экран на миг вставал стоя (заметил пользователь 2026-12-30).
 *  Меню памяти почти не держит, поэтому здесь перезагрузка не нужна; обратно, из мира, — по-прежнему нужна (goTo) */
async function leave(query: string) {
  if (going.on) return; halt(true); if (query.startsWith('?world') && matchMedia('(min-width:900px) and (pointer:fine)').matches) seize();
  if (query.startsWith('?world')) openLoading(); else { document.documentElement.classList.remove('quiet'); $('loadT').textContent = t('loading') + version + '…'; $('load').hidden = false; $('load').style.zIndex = '50'; }
  if (!await moveTo(query)) return; lay();
  try { gone = true; stage.now = () => null; stage.cut(); set.hidden = true; set.innerHTML = ''; home.replaceWith(set); main.remove(); openHere(); worldGfx(); going.on = false; await import('./boot.ts'); $('load').style.zIndex = ''; } catch (e) { mc.noteErr(e); location.reload(); }
}
face.onclick = e => { const id = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m; if (!id) return;
  if (id === 'quit') quit(); else if (id === 'edit') leave('?edit'); else if (id === 'lang') push('set', 'lang'); else if (id === 'worlds' && !soloList().length) { blank(); push('create'); } /* миров нет — сразу создание, как в игре */ else push(id); };

// ─── МИРЫ ────────────────────────────────────────────────────────────────
const saves: Saves = { path, go: p => push(p), back: () => up(), open: id => leave('?world=' + id) };

// ─── НАСТРОЙКИ ───────────────────────────────────────────────────────────
const host: Host = { path: () => path().slice(1), go: p => push(p), back: () => up(), cur: plain, say: s => alert(s), menu: true,
  async apply(key, v) {
    if (key === 'theme') { setTheme(v); if (st.dark) await makeDark(PICS).catch(mc.noteErr); theme(); }
    else if (key === 'lang') { st.lang = v; store.set('mfb-lang', v); await mc.loadNames(v).catch(mc.noteErr); }
    else if (key === 'ver') { if (v !== version) { store.set('mfb-ver', v); location.reload(); } return; }
    else put(key, v);
    saveGfx();
  } };

addEventListener('resize', () => { if (gone) return; scene(); if (!path().length) draw(); }); /* экраны поверх следят за размером сами */ main.addEventListener('contextmenu', e => { if (!(e.target as HTMLElement).closest('.seed,input')) e.preventDefault(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && path().length && !going.on && !gone) up(); });

// щелчок кнопок — как в игре; звук скачивается один раз, при первом нажатии
let click: Promise<string | null> | null = null;
main.addEventListener('click', e => { const loud = (gfx.vol ?? 1) * (gfx.v_ui ?? 1); if (!loud || !(e.target as HTMLElement).closest('button')) return;
  (click ??= mc.soundFile('random/click_stereo').then(b => b && URL.createObjectURL(new Blob([b], { type: 'audio/ogg' })), () => null)).then(u => { if (!u) return; const a = new Audio(u); a.volume = Math.min(1, loud * .25); a.play().catch(() => {}); }); }, true);

// сразу — пейзаж и логотип; кнопки — только с настоящими картинками. Запасных, серых, нет: люди принимали их за поломку (решил пользователь 2026-12-30).
// Картинки берутся с устройства (public/sw.js); нет их там и нет сети — так и пишем, и пробуем снова
const ready = () => { if (gone || !main.classList.contains('wait')) return; main.classList.remove('wait'); hold.remove(); draw(); first(); };
// ─── ПЕРВЫЙ ЗАХОД ────────────────────────────────────────────────────────
/** скачать всю игру один раз, вместе со звуками, одной полоской (просил пользователь 2026-12-29 и 30): дальше ничего не ждёт интернета, и играть можно без него. Можно не ждать: пока открыто меню, остальное докачается */
let hid = false; /** окно первого захода уже было: скачалось (хотя бы почти) или его закрыли. Не хватает пары файлов — докачаем молча, а не мигаем окном на каждом входе (заметил пользователь 2027-01-02) */ const SEEN = 'mfb-got';
/** один раз: игра идёт на встроенной видеокарте — как включить мощную (ui/gpu.ts). Потом — в настройках, «MF-Blocks» */
function gpuTip() { if (gone || path().length || store.get('mfb-gpu') || !advisable()) return; store.set('mfb-gpu', '1'); push('set', 'gpu'); }
function first() {
  const need = (['game', 'sound'] as Kind[]).filter(k => !full(k) && (k === 'game' || !dear())); if (!need.length || !navigator.onLine || store.get(SEEN) === version) { gpuTip(); return void later(150); } /** уже пройдено и всего: байт, файлов */ const was = [0, 0], all = [0, 0]; const box = document.createElement('div'); box.className = 'got'; let bad = false;
  /** у давнего игрока почти всё уже есть, только пометки ещё нет — пять секунд смотрим молча */ const old = need.some(k => +(store.get((k === 'game' ? 'mfb-one-' : 'mfb-snd-') + k + '-' + version) || 0) > 100); setTimeout(() => { if (!hid) main.append(box); }, old ? 5000 : 0);
  const show = () => { if (hid) return; const w = work.state ?? { got: 0, have: 0 }, s = all[0] ? { got: was[0] + w.got, all: all[0], have: was[1] + w.have, files: all[1] } : null, D = devicePixelRatio || 1, S = Math.max(1, Math.floor(Math.min(cap(most()), innerWidth / 212, innerHeight / 150) * D)) / D, k = s ? (s.got / s.all + s.have / s.files) / 2 : 0 /* и по размеру, и по числу: мелких много, а весят они мало */, mb = (n: number) => (n / 1e6).toFixed(1); box.style.setProperty('--s', String(S)); skinVars(box);
    box.innerHTML = `<div class="ps"><p>${esc(t(bad ? 'fiBad' : 'fiGet'))}</p><div class="bar"><i style="width:${k * 100}%"></i></div><p class="dim">${s ? esc(t('fiOf').replace('%', mb(s.got)).replace('%', mb(s.all))) : esc(t(bad ? 'fiErr' : 'fiPrep'))}${s && !bad ? ' · ' + esc(t(work.kind === 'sound' ? 'fiSound' : 'fiGame')) : ''}${work.why ? '<br>' + esc(bad ? work.why : t('fiWait')) : ''}</p><p class="dim">${esc(t('fiWhy'))}</p><button class="mcB" data-skip><span>${esc(t(bad ? 'fiGo' : 'fiSkip'))}</span></button></div>`; };
  /** осталась горстка файлов, а сервер велит ждать (GitHub: «много запросов») — играть уже можно, их докачаем потом. Раньше окно стояло с полной полоской до нескольких минут (заметил пользователь 2027-01-01) */
  const nearly = () => all[1] > 0 && was[1] + (work.kind ? work.state?.have ?? 0 : 0) >= all[1] * .98, watch = setInterval(() => { if (work.why && nearly()) end(); }, 1000);
  const end = () => { hid = true; store.set(SEEN, version); clearInterval(watch); box.remove(); gpuTip(); }; box.onclick = e => { if ((e.target as HTMLElement).closest('[data-skip]')) end(); }; addEventListener('resize', show); show();
  (async () => { const l = await sizes(); for (const k of need) { all[0] += l[k].all; all[1] += l[k].files; } for (const k of need) { await grab(k, show); was[0] += work.state?.got ?? 0; was[1] += work.state?.have ?? 0; } /* не хватило пары файлов — звуки всё равно качаем */ })().catch(mc.noteErr).then(() => { if (hid || need.every(full) || nearly()) { end(); setTimeout(() => { if (!gone) void later(150); }, need.every(full) ? 0 : 60000); } else { clearInterval(watch); bad = true; show(); } });
}
/** картинка скачана и разобрана — появится сразу, а не следом за кнопкой */
const look = (p: string) => { const im = new Image(); im.src = G('sprites/' + p); return im.decode().then(() => true, () => false); };
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms)), hold = document.createElement('p'); hold.className = 'hold';
onTheme(async () => { if (gone) return; if (st.dark) await makeDark(PICS).catch(mc.noteErr); if (!gone) { theme(); draw(); } });
theme(); draw(); quickFont(); $('load').hidden = true;
(async () => {
  let shown = false; const words = mc.loadLight(version, st.lang).then(() => loadFont()).catch(mc.noteErr).then(() => { if (shown) draw(); }), tell = setInterval(() => { hold.textContent = t(navigator.onLine === false ? 'tiNet' : 'tiPics'); if (!hold.parentNode) main.append(hold); }, 1500);
  await Promise.race([words, sleep(8000)]); // слова и шрифт молчат 8 с — покажем со своими, потом сменим
  for (;;) { if (st.dark) await Promise.race([makeDark(PICS), sleep(8000)]).catch(mc.noteErr); if (gone) break; const all = await Promise.all(['button', 'button_highlighted', 'button_disabled'].map(n => look('widget/' + n))); if (all.every(Boolean)) break; await Promise.race([sleep(3000), new Promise<void>(r => addEventListener('online', () => r(), { once: true }))]); }
  clearInterval(tell); await Promise.race([Promise.all(['friends/friends', 'icon/language', 'icon/accessibility'].map(look)), sleep(1500)]); shown = true; ready();
  for (const n of ['widget/slider', 'widget/slider_highlighted', 'widget/slider_handle', 'widget/slider_handle_highlighted', 'widget/tab', 'widget/tab_selected', 'world_list/join', 'world_list/join_highlighted']) void look(n); // экраны поверх — тоже без догрузки на глазах
})();
