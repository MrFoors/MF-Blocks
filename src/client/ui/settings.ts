import '../../editor/hold.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../../core/assets/mc.ts';
import { closePause } from './pause.ts';
import { st, store } from '../state.ts';
import { $, T, t, version } from '../text.ts';
import { Gfx, applyGfx, gfx } from '../../render/scene.ts';
import { esc, menu, toast, ui } from '../../editor/tools.ts';
import { icon } from '../../render/icons.ts';
import { PRESETS as BRUSHES, fixBrush, type Brush } from '../../editor/brush.ts';
import { BIOMES } from '../../core/world/biomes.ts';
import { dGet, dPut, readSchem } from './projects.ts';
import { keepList } from '../../core/world/leaves.ts';
import { showTpl } from '../../editor/templates.ts';
import { conflicts } from '../../core/assets/packs.ts';
import { dirtyAll } from '../../render/chunks.ts';
import { sizeHud } from './hotbar.ts';
import { inv, layoutInv } from './inventory.ts';
import { setSkin, fixSkin, skinByNick } from '../../render/player.ts';
import { mySkin } from '../walk.ts';
import { at, dayOf, MARKS, wall } from '../../core/world/day.ts';
import { dayTime, onDay } from '../day.ts';
import { onSky, skyNow } from '../weather.ts';
import { rainFar } from '../../render/rain.ts';
import { sendSky, sendTime, turning } from '../../editor/edit.ts';

// ─── НАСТРОЙКИ ───────────────────────────────────────────────────────────
// тема и графика: каждый подстраивает под своё устройство (слабый телефон — быстрее, ПК — качество)
export const PRESETS: Record<string, Partial<Gfx>> = { pFast: { dist: 128, res: .75, shadow: 'off', deco: 'near', leaves: 'fast' }, pBal: { dist: 0, res: 0, shadow: 'auto', deco: 'near' }, pHi: { dist: 0, res: 1, shadow: 'on', deco: 'all' } };
export const ROWS: [string, string, [any, string][]][] = [ // [название, что меняет, [значение, подпись][]]
  ['sLang', 'lang', [['ru', 'Русский'], ['uk', 'Українська'], ['en', 'English']]],
  ['sTheme', 'theme', [[true, 'dark'], [false, 'light']]],
  ['sVer', 'ver', mc.VERSIONS.map(v => [v, v])],
  ['sDist', 'dist', [[64, '64'], [128, '128'], [256, '256'], [0, 'all2']]],
  ['sRes', 'res', [[0, 'auto'], [1, '100%'], [.75, '75%'], [.5, '50%']]],
  ['sShadow', 'shadow', [['auto', 'auto'], ['on', 'on'], ['off', 'off']]],
  ['sDeco', 'deco', [['near', 'hide'], ['all', 'show']]],
  ['sDyn', 'dyn', [[true, 'on'], [false, 'off']]],
  ['sLeaves', 'leaves', [['fast', 'lFast'], ['own', 'lOwn'], ['pack', 'lPack']]],
  ['sGui', 'gui', [[0, 'auto'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']]],
  ['sFps', 'fps', [[true, 'on'], [false, 'off']]],
  ['sAnim', 'anim', [[true, 'on'], [false, 'off']]],
  ['sGrav', 'grav', [[true, 'on'], [false, 'off']]],
  ['sDrops', 'drops', [[true, 'on'], [false, 'off']]],
  ['sVol', 'vol', [[0, 'off'], [.25, '25%'], [.5, '50%'], [.75, '75%'], [1, '100%']]],
  ['sFlow', 'flow', [[true, 'on'], [false, 'off']]],
  ['sFire', 'fire', [[true, 'on'], [false, 'off']]],
  ['sDragon', 'dragon', [[false, 'off'], [true, 'on']]], // дракон ломает блоки на пути
  ['sGrow', 'grow', [[3, 'grow1'], [30, 'grow10'], [300, 'grow100'], [0, 'off']]], // randomTickSpeed: как в игре, ×10, ×100
  ['sWeather', 'weather', [[false, 'wClear'], [true, 'wSnow'], ['storm', 'wStorm']]], // осадки: снег в холодных биомах
  ['sTurns', 'turns', [[true, 'on'], [false, 'off']]], // погода меняется сама — в одиночном мире
  ['sRain', 'rain', [[0, 'off'], [5, 'rNear'], [10, 'rFar']]],
  ['sTime', 'time', [['morning', 'nMorn'], ['noon', 'nNoon'], ['evening', 'nEve'], ['night', 'nNight'], ['midnight', 'nMid']]], // часы мира — вперёд, до этого времени
  ['sCycle', 'cycle', [[true, 'on'], [false, 'off']]],
  ['sClouds', 'clouds', [[true, 'on'], [false, 'off']]],
  ['sAniso', 'aniso', [[0, 'auto'], [1, 'off'], [4, '×4'], [8, '×8']]], // земля вдали чётче, но дороже: в игре — «Фильтрация текстур»
  ['sEven', 'even', [[false, 'off'], [true, 'on']]], // не успевает на 60 — ровные 30 вместо скачков
  ['sLight', 'light', [[true, 'on'], [false, 'off']]], // темнота ночью и в пещерах, свет факелов — только в «Прогулке»
  ['sGlow', 'glow', [[true, 'on'], [false, 'off']]],
  ['sDiff', 'diff', [[0, 'dif0'], [1, 'dif1'], [2, 'dif2'], [3, 'dif3']]],
  ['sMode', 'mode', [['creative', 'gmC'], ['survival', 'gmS']]],
  ['sSkin', 'skin', [['steve', 'Steve'], ['alex', 'Alex'], ['ari', 'Ari'], ['efe', 'Efe'], ['kai', 'Kai'], ['makena', 'Makena'], ['noor', 'Noor'], ['sunny', 'Sunny'], ['zuri', 'Zuri'], ['own', 'skOwn'], ['nick', 'skNick']]], // скины игры (DefaultPlayerSkin) и свой файл
  ['sArms', 'arms', [['wide', 'aWide'], ['slim', 'aSlim']]],
  ['sSkin3d', 'skin3d', [[true, 'on'], [false, 'off']]], // объёмный второй слой (как мод 3D Skin Layers)
];
// разделы настроек: строки из ROWS по ключу; 'pre' — «Сразу всё», 'pack' — ресурспак.
// Окно настроек — список разделов (с тем, что сейчас выбрано), тап — страница раздела, ‹ — обратно к списку
const GROUPS: [string, string[]][] = [['gGen', ['lang', 'theme', 'vol', 'ver', 'grav', 'drops', 'flow', 'fire', 'dragon', 'grow', 'weather', 'turns', 'time', 'cycle', 'mode', 'diff', 'skin', 'arms', 'skin3d']], ['gGfx', ['pre', 'dist', 'res', 'shadow', 'deco', 'leaves', 'clouds', 'rain', 'light', 'glow', 'aniso', 'even', 'dyn']], ['pkTitle', ['pack']], ['gUi', ['gui', 'fps', 'anim']]];
const HINT = { aniso: 'sAnisoH', light: 'sLightH', glow: 'sGlowH', gui: 'sGuiH', dist: 'sDistH', ver: 'sVerH', leaves: 'sLeavesH', dyn: 'sDynH', grav: 'sGravH', drops: 'sDropsH', flow: 'sFlowH', fire: 'sFireH', dragon: 'sDragonH', grow: 'sGrowH', weather: 'sWeatherH', turns: 'sTurnsH', rain: 'sRainH', time: 'sTimeH', cycle: 'sCycleH', mode: 'sModeH', diff: 'sDiffH', skin: 'sSkinH', skin3d: 'sSkin3dH' };
const cur = (key: string) => key === 'theme' ? st.dark : key === 'lang' ? st.lang : key === 'ver' ? version : key === 'time' ? markNow() : key === 'weather' && turning() ? skyNow() : key === 'rain' ? rainFar() : key === 'cycle' || key === 'turns' || key === 'clouds' || key === 'light' || key === 'glow' ? gfx[key] !== false  : key === 'aniso' ? gfx.aniso ?? 0 : gfx[key];
/** какое сейчас время из списка (рядом с меткой — в пределах получаса игры) */
const markNow = () => Object.entries(MARKS).find(([, m]) => Math.abs(at(dayTime()) - m) < 500)?.[0];
for (const on of [onDay, onSky]) on(() => { if (!$('set').hidden && view.startsWith('cat:')) showSet(); });
function rowHTML(key: string) {
  if (key === 'pre') { const pre = Object.entries(PRESETS).find(([, p]) => Object.entries(p).every(([k, v]) => gfx[k] === v))?.[0];
    return `<div class="row"><span>${esc(t('sPreset'))}</span><div class="seg">${Object.keys(PRESETS).map(k => `<button data-pre="${k}"${k === pre ? ' class="on"' : ''}>${esc(t(k))}</button>`).join('')}</div></div>`; }
  if (key === 'pack') return `<div class="row"><button class="pkOpen" data-pk="open"><span>${esc(mc.packName || t('packOff'))}</span><b>›</b></button><small>${esc(t('packH'))}</small></div>`;
  const r = ROWS.findIndex(x => x[1] === key), [name, , opts] = ROWS[r];
  return `<div class="row"><span>${esc(t(name))}</span><div class="seg${key === 'time' ? ' wrap g3' : ''}">${opts.map(([v, l], i) =>
    `<button data-r="${r}" data-i="${i}"${cur(key) === v ? ' class="on"' : ''}>${esc(T[st.lang][l] ?? l)}</button>`).join('')}</div>${HINT[key] ? `<small>${esc(t(HINT[key]).replace('%h', wall(dayTime())).replace('%d', String(dayOf(dayTime()))))}</small>` : ''}</div>`;
}
// ─── РЕСУРСПАКИ ──────────────────────────────────────────────────────────
// как в игре: список паков (вкл/выкл, ↑↓ — порядок, верхний главный, ✕ — удалить) и «Конфликты» — спорные текстуры,
// у каждой выбираешь пак. Меняется сразу в списке, в мире — после «Применить» (страница перезапускается)
let view: string = 'set', // set — список разделов, cat:<раздел> — страница раздела, packs / conf — ресурспаки
   pkDirty = false, urls: string[] = [];
const head = (title: string) => `<div class="ph"><button data-back aria-label="${esc(t('back'))}">‹</button><b>${esc(title)}</b><button data-x aria-label="close">✕</button></div>`;
const applyBtn = () => pkDirty ? `<button class="pkApply" data-pk="apply">${esc(t('pkApply'))}</button>` : '';
function packsHTML() {
  const l = mc.packList(), nc = conflicts(mc.loadedPacks()).length;
  return head(t('pkTitle')) + `<section class="sg"><small>${esc(t('pkHint'))}</small>` +
    (l.length ? l.map((p, i) => `<div class="pkRow${p.on ? '' : ' off'}"><button class="pkOn${p.on ? ' on' : ''}" data-pk="on" data-i="${i}" aria-label="on">${p.on ? '✓' : ''}</button><span>${esc(p.name)}</span>` +
      `<button data-pk="up" data-i="${i}"${i ? '' : ' disabled'} aria-label="up">↑</button><button data-pk="down" data-i="${i}"${i < l.length - 1 ? '' : ' disabled'} aria-label="down">↓</button><button class="del" data-pk="del" data-i="${i}" aria-label="delete">✕</button></div>`).join('')
      : `<small>${esc(t('pkNone'))}</small>`) +
    `<button data-pk="load">${esc(t('pkAdd'))}</button>` + (nc ? `<button data-pk="conf">${esc(t('pkConf'))} — ${nc}</button>` : '') + applyBtn() + `</section>`;
}
function confHTML() {
  for (const u of urls) URL.revokeObjectURL(u); urls = [];
  const ps = mc.loadedPacks(), picks = mc.packPicks(), cs = conflicts(ps);
  return head(t('pkConf')) + `<section class="sg"><small>${esc(t('pkConfH'))}</small><div class="seg">${ps.map(p => `<button data-pk="all" data-id="${esc(p.id)}">${esc(t('pkAll').replace('%', p.name))}</button>`).join('')}</div>${applyBtn()}</section>` +
    (cs.length ? `<section class="sg">${cs.map(([path, ids]) => { const win = picks[path] && ids.includes(picks[path]) ? picks[path] : ids[0];
      return `<div class="pkConf"><span>${esc(path.replace(/^textures\/block\/|\.png$/g, ''))}</span>${ids.map(id => `<button data-pk="pick" data-path="${esc(path)}" data-id="${esc(id)}"${id === win ? ' class="on"' : ''} title="${esc(ps.find(p => p.id === id)?.name || id)}"><img data-tex="${esc(path)}" data-id="${esc(id)}" alt="" loading="lazy"></button>`).join('')}</div>`; }).join('')}</section>`
      : `<section class="sg"><small>${esc(t('pkConfNone'))}</small></section>`);
}
async function fillTex() { // картинки текстур — из самих паков
  for (const im of $('setBox').querySelectorAll<HTMLImageElement>('img[data-tex]')) {
    const b = await mc.packFile(im.dataset.id, im.dataset.tex); if (!b || !im.isConnected) continue;
    const u = URL.createObjectURL(b); urls.push(u); im.src = u;
  }
}
// сборка сайта: дата и коммит (задаёт сборка на GitHub; локально — «разработка»)
const BUILD = (import.meta as any).env?.VITE_BUILD || 'разработка';
export function showSet() {
  if (view === 'packs' || view === 'conf') { $('setBox').innerHTML = view === 'packs' ? packsHTML() : confHTML(); $('set').hidden = false; if (view === 'conf') fillTex(); return; }
  const g = view.startsWith('cat:') && GROUPS.find(([k]) => k === view.slice(4));
  $('setBox').innerHTML = g // страница раздела
    ? head(t(g[0])) + `<section class="sg">${g[1].map(rowHTML).join('')}</section>`
    : head(t('set')) + `<section class="cats">${GROUPS.map(([k]) => `<button class="catB" data-cat="${k}"><svg viewBox="0 0 24 24">${CAT_ICON[k]}</svg><span><b>${esc(t(k))}</b><small>${esc(catNow(k))}</small></span><i>›</i></button>`).join('')}</section>`
      + `<button class="benchB" data-bench><b>${esc(t('sBench'))}</b><small>${esc(t('sBenchH'))}</small></button>` // замер на этом телефоне: графика, сборка мира, ядро
      + `<p class="build">${esc(BUILD)}</p>`; // какая версия сайта открыта (проверить, что обновилась)
  $('set').hidden = false;
}
// подпись под разделом в списке — что сейчас выбрано (коротко)
const CAT_ICON = {
  gGen: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  gGfx: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  pkTitle: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  gUi: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/>',
};
function catNow(g: string) {
  if (g === 'pkTitle') return mc.packName || t('packOff');
  const keys = GROUPS.find(([k]) => k === g)![1], out: string[] = [];
  for (const key of keys) {
    if (key === 'pre') { const pre = Object.entries(PRESETS).find(([, p]) => Object.entries(p).every(([k, v]) => gfx[k] === v))?.[0]; if (pre) out.push(t(pre)); continue; }
    const r = ROWS.find(x => x[1] === key); if (!r) continue;
    const o = r[2].find(([v]) => v === cur(key)); if (!o) continue;
    out.push(o[1] === 'on' || o[1] === 'off' ? t(r[0]) + (o[0] ? ' ✓' : ' ✗') : T[st.lang][o[1]] ?? o[1]); // вкл/выкл — «Счётчик FPS ✓», остальное — само значение
  }
  return out.slice(0, 4).join(' · ');
}
$('setB').onclick = () => { menu.hidden = true; view = 'set'; showSet(); };
$('set').onclick = async e => {
  const el = e.target as HTMLElement, b = el.closest<HTMLElement>('button');
  if (el === $('set') || b?.hasAttribute('data-x')) { $('set').hidden = true; view = 'set'; return; }
  if (b?.hasAttribute('data-back')) { if (view === 'set') { $('set').hidden = true; menu.hidden = false; } else { view = view === 'conf' ? 'packs' : 'set'; showSet(); } return; } // назад — на уровень выше
  if (!b) return;
  if (b.hasAttribute('data-bench')) { $('set').hidden = true; closePause(); view = 'set'; (await import('../../render/bench.ts')).runBench(); return; }
  if (b.dataset.cat) { view = b.dataset.cat === 'pkTitle' ? 'packs' : 'cat:' + b.dataset.cat; return showSet(); } // раздел (ресурспаки — сразу их список)
  const pk = b.dataset.pk;
  if (pk) {
    const l = mc.packList(), i = +b.dataset.i;
    if (pk === 'open') view = 'packs';
    else if (pk === 'load') return $('packFile').click();
    else if (pk === 'apply') return location.reload();
    else if (pk === 'conf') view = 'conf';
    else if (pk === 'on') { l[i].on = !l[i].on; mc.savePacks(l); pkDirty = true; }
    else if (pk === 'up' || pk === 'down') { const j = pk === 'up' ? i - 1 : i + 1; [l[i], l[j]] = [l[j], l[i]]; mc.savePacks(l); pkDirty = true; }
    else if (pk === 'del') { if (!confirm(t('pkDel').replace('%', l[i].name))) return; await mc.delPack(l[i].id); pkDirty = true; }
    else if (pk === 'pick' || pk === 'all') { // выбор пака для текстуры; совпал с порядком — выбор не нужен
      const picks = mc.packPicks(), cs = conflicts(mc.loadedPacks());
      for (const [path, ids] of pk === 'all' ? cs : cs.filter(([p]) => p === b.dataset.path)) {
        if (!ids.includes(b.dataset.id)) continue;
        if (ids[0] === b.dataset.id) delete picks[path]; else picks[path] = b.dataset.id;
      }
      mc.savePicks(picks); pkDirty = true;
    }
    return showSet();
  }
  if (b.dataset.pre) { const was = gfx.leaves; Object.assign(gfx, was === 'fast' && { leaves: 'own' }, PRESETS[b.dataset.pre]); if (gfx.leaves !== was) dirtyAll(); } // «Быстро» — простая листва, остальные возвращают пышную; листву из пака не трогают
  else { const [, key, opts] = ROWS[+b.dataset.r], v = opts[+b.dataset.i][0];
    if (key === 'theme') { st.dark = v; store.set('mfb-theme', st.dark ? 'dark' : 'light'); document.documentElement.classList.toggle('light', !st.dark); ui(); }
    else if (key === 'lang') { st.lang = v; store.set('mfb-lang', v); await mc.loadNames(v).catch(() => {}); ui(); }
    else if (key === 'time') return sendTime(v); // ответ ядра обновит страницу
    else if (key === 'weather' && turning()) return sendSky(v);
    else if (key === 'ver') { if (v !== version) { store.set('mfb-ver', v); location.reload(); } return; }
    else if (key === 'skin' && v === 'own') return $('skinFile').click(); // свой скин — после выбора файла
    else if (key === 'skin' && v === 'nick') { // скин по нику лицензии (как SkinsRestorer): руки — по профилю игрока
      const n = prompt(t('skNickQ'), store.get('mfb-skin-nick') || '')?.trim(); if (!n) return;
      toast(t('skNickWait')); const r = await skinByNick(n); if (!r) return toast(t('skNickBad'));
      store.set('mfb-skin-nick', n); if (r.data) store.set('mfb-skin-own', r.data); gfx.skin = r.data ? 'nick' : 'steve'; gfx.arms = r.slim ? 'slim' : 'wide'; }
    else { gfx[key] = v; if (key === 'leaves') dirtyAll(); if (key === 'gui') { sizeHud(); if (!inv.hidden) layoutInv(); } } }
  store.set('mfb-gfx', JSON.stringify(gfx)); applyGfx(); showSet(); setSkin(mySkin()).catch(() => {});
};
// свой скин: картинка 64×64 или старая 64×32 — переделывается, как в игре (fixSkin)
$('skinFile').onchange = () => { const f = ($('skinFile') as HTMLInputElement).files?.[0]; ($('skinFile') as HTMLInputElement).value = ''; if (!f) return;
  const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => {
    const d = fixSkin(im); if (!d) return toast(t('skBad'));
    store.set('mfb-skin-own', d); gfx.skin = 'own'; store.set('mfb-gfx', JSON.stringify(gfx)); showSet(); setSkin(mySkin()).catch(() => toast(t('skBad'))); };
    im.onerror = () => toast(t('skBad')); im.src = r.result as string; }; r.readAsDataURL(f); };
applyGfx();
$('packFile').onchange = async e => { // новый пак — наверх списка; пак без блоков не добавляется (в редакторе от него толку нет)
  const f = (e.target as HTMLInputElement).files[0]; (e.target as HTMLInputElement).value = ''; if (!f) return;
  try { await mc.addPack(f); pkDirty = true; view = 'packs'; showSet(); } catch (err) { console.error(err); toast(t(err?.message === 'noblocks' ? 'pkNoBlocks' : 'packBad')); }
};

// ─── КИСТЬ ───────────────────────────────────────────────────────────────
// готовые кисти (editor/brush.ts) + свои: подкрутил режим/форму/размер/смесь — «Сохранить как свою»
export let myBrushes: Brush[] = (() => { try { return (JSON.parse(store.get('mfb-brushes')) || []).map(fixBrush); } catch { return []; } })();
export const brushName = (b: Brush) => b.name || t('b_' + b.id);
const SHAPED = /add|erase|paint|biome/, TERR = /raise|lower|smooth|flatten/;
// штампы — постройки из .schem (дерево, камень…): список в localStorage, блоки — в хранилище браузера
type Stamp = { id: string, name: string, n: number };
const stamps = (): Stamp[] => { try { return JSON.parse(store.get('mfb-stamps')) || []; } catch { return []; } };
const skey = (id: string) => 'https://mfb.local/stamp/' + id, scache = new Map<string, any[]>();
export async function stampBlocks(id: string) {
  if (!id) return null; if (!scache.has(id)) { const d = await dGet(skey(id)); if (!d) return null; scache.set(id, keepList(JSON.parse(d))); }
  return scache.get(id);
}
$('stampFile').onchange = async e => {
  const f = (e.target as HTMLInputElement).files[0]; (e.target as HTMLInputElement).value = ''; if (!f) return;
  try {
    const { list } = await readSchem(f), id = Date.now().toString(36);
    if (!await dPut(skey(id), JSON.stringify(list))) throw new Error('storage');
    store.set('mfb-stamps', JSON.stringify([...stamps(), { id, name: f.name.replace(/\.(schem|schematic|litematic|nbt)$/i, ''), n: list.length }]));
    st.brush.stamp = id; saveBrush();
  } catch (err) { console.error(err); toast(t('bad')); }
};
// ─── ПАНЕЛЬ КИСТИ ─────────────────────────────────────────────────────────
// выезжает снизу над хотбаром (сцена и хотбар доступны — подкрутил и сразу рисуешь); иконки вместо слов, ползунки с заливкой
const I = (d: string) => `<svg viewBox="0 0 24 24">${d}</svg>`;
const MI: Record<string, string> = {
  add: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 9v6M9 12h6"/>',
  erase: '<path d="M4 16l9-9 6 6-6 6H8z"/><path d="M10 10l6 6M13 21h8"/>',
  paint: '<rect x="4" y="3" width="14" height="6" rx="1.5"/><path d="M18 6h2v5h-8v3"/><rect x="10.5" y="14" width="3" height="7" rx="1"/>',
  raise: '<path d="M3 20l6-8 4 5 3-4 5 7z"/><path d="M12 9V3M9 6l3-3 3 3"/>',
  lower: '<path d="M3 14l5 6h8l5-6"/><path d="M12 3v10M9 10l3 3 3-3"/>',
  smooth: '<path d="M3 15c3-6 6-6 9 0s6 6 9 0"/><path d="M3 20h18"/>',
  flatten: '<path d="M3 12h18"/><path d="M12 3v5M9 6l3 2 3-2M12 21v-5M9 18l3-2 3 2"/>',
  path: '<path d="M4 20c4 0 4-6 8-6s4-6 8-6"/><circle cx="4" cy="20" r="1.5"/><circle cx="20" cy="8" r="1.5"/>',
  stamp: '<path d="M9 3h6v5l3 3H6l3-3z"/><path d="M5 15h14v3H5zM4 21h16"/>',
  biome: '<path d="M3 20h18"/><path d="M6 20c0-5 2-9 6-9s6 4 6 9"/><path d="M12 11V4M12 7l3-2M12 9l-3-2"/>',
  sphere: '<circle cx="12" cy="12" r="8"/><path d="M4 12c3 3 13 3 16 0"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12L4 7.5M12 12v9"/>',
  cylinder: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/>',
  line: '<path d="M4 18L20 6"/>', wave: '<path d="M3 12c3-6 6-6 9 0s6 6 9 0"/>', bolt: '<path d="M13 2L5 13h6l-1 9 8-12h-6z"/>',
  river: '<path d="M3 8c3 2 6 2 9 0s6-2 9 0M3 15c3 2 6 2 9 0s6-2 9 0"/>',
  save: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="M12 7v6M9 10h6"/>', del: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  down: '<path d="M6 9l6 6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>', load: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M4 15v5h16v-5"/>',
};
const iconOf = (b: Brush) => MI[b.mode === 'path' ? b.style : b.mode];
const bp = $('bp'), noanim = () => document.documentElement.classList.contains('noanim'), later = (ms: number, f: () => void) => setTimeout(f, noanim() ? 0 : ms);
// два вида: полный (всё) и мини-полоса (кисть, режим и числа — их можно менять, не открывая полный)
let full = false, lastMode = '', pop = '', sig = '', anim = false;
const MINI_H = 54;
// числа кисти: [поле, подпись, мин, макс, шаг] — какие есть у этого режима
const ranges = (b: Brush): [keyof Brush, string, number, number, number][] => {
  const m = b.mode, r: [keyof Brush, string, number, number, number][] = [];
  if (m !== 'stamp') r.push(['size', 'bSize', 1, 31, m === 'path' ? 1 : 2]);
  if ((SHAPED.test(m) && b.shape === 'cylinder') || m === 'path') r.push(['height', m === 'path' && b.style === 'river' ? 'bDepth' : 'bHeight', 1, 16, 1]);
  if (SHAPED.test(m)) r.push(['noise', 'bNoise', 0, 1, .1]);
  if (TERR.test(m)) r.push(['strength', 'bStrength', 1, 10, 1]);
  if (m === 'path' && b.style !== 'line') r.push(['amp', 'bAmp', 0, 12, 1], ['period', 'bPeriod', 4, 48, 2]);
  if (m === 'stamp') r.push(['gap', 'bGap', 2, 32, 1]);
  return r;
};
const seg = (k: keyof Brush, opts: [any, string, string?][]) => `<div class="bpSeg">${opts.map(([v, l, ic]) =>
  `<button data-bk="set" data-k="${k}" data-v="${v}"${st.brush[k] === v ? ' class="on"' : ''}>${ic ? I(MI[ic]) : ''}<span>${esc(t(l))}</span></button>`).join('')}</div>`;
const rng = ([k, label, min, max, step]: [keyof Brush, string, number, number, number]) =>
  `<label class="bpR"><span>${esc(t(label))}</span><b data-out="${k}">${show(k, st.brush[k] as number)}</b><input type="range" data-rk="${k}" min="${min}" max="${max}" step="${step}" value="${st.brush[k]}" style="--p:${((st.brush[k] as number) - min) / (max - min) * 100}%"></label>`;
const show = (k: string, v: number) => k === 'noise' ? Math.round(v * 100) + '%' : String(v);
const sec = (title: string, body: string) => `<section><h4>${esc(t(title))}</h4>${body}</section>`;
// биомы: сначала обычного мира (по имени), потом Незер и Энд
const NETHER = /^(nether_wastes|soul_sand_valley|crimson_forest|warped_forest|basalt_deltas)$/, END = /^(the_end|small_end_islands|end_midlands|end_highlands|end_barrens|the_void)$/;
export const biomeName = (id: string) => mc.NAMES['biome.minecraft.' + id] || id.replace(/_/g, ' ');
const biomeList = () => [...BIOMES.keys()].sort((a, c) => (+NETHER.test(a) + 2 * +END.test(a)) - (+NETHER.test(c) + 2 * +END.test(c)) || biomeName(a).localeCompare(biomeName(c)));
const modeName = (b: Brush) => (b.mode === 'biome' ? biomeName(b.biome) + ' · ' : '') + t('m_' + b.mode) + (b.mode === 'path' ? ' · ' + t({ line: 'b_plain', wave: 'b_wave', bolt: 'b_bolt', river: 'b_river' }[b.style]) : '');
function fullHTML(enter: boolean) {
  const b = st.brush, all = [...BRUSHES, ...myBrushes], mine = myBrushes.some(m => m.id === b.id), m = b.mode;
  const usesBlocks = /add|paint/.test(m) || (m === 'path' && b.style !== 'river');
  return `<div class="bpHead"><button class="bpGrab" data-bk="collapse" aria-label="collapse"></button><i>${I(iconOf(b))}</i><b>${esc(brushName(b))}</b>${m !== 'stamp' ? `<em data-out="size">${b.size}</em>` : ''}<span class="sp"></span>
      <button data-bk="save" aria-label="${esc(t('bSave'))}" title="${esc(t('bSave'))}">${I(MI.save)}</button>${mine ? `<button data-bk="del" class="del" aria-label="${esc(t('bDel'))}">${I(MI.del)}</button>` : ''}<button data-bk="collapse" aria-label="collapse">${I(MI.down)}</button></div>
    <div class="bpBody${enter ? ' in' : ''}">` +
    sec('bPresets', `<div class="bpPre">${all.map((x, i) => `<button data-bk="pick" data-i="${i}"${x.id === b.id ? ' class="on"' : ''}>${I(iconOf(x))}<span>${esc(brushName(x))}</span></button>`).join('')}</div>`) +
    (SHAPED.test(m) ? sec('bShape', seg('shape', [['sphere', 'sh_sphere', 'sphere'], ['cube', 'sh_cube', 'cube'], ['cylinder', 'sh_cylinder', 'cylinder']])) : '') +
    (m === 'path' ? sec('bStyle', seg('style', [['line', 'b_plain', 'line'], ['wave', 'b_wave', 'wave'], ['bolt', 'b_bolt', 'bolt'], ['river', 'b_river', 'river']])) : '') +
    (m === 'stamp' ? sec('bStamps', `<div class="bpSeg wrap">${stamps().map(x => `<button data-bk="stamp" data-id="${x.id}"${b.stamp === x.id ? ' class="on"' : ''}><span>${esc(x.name)}</span></button>`).join('')}<button data-bk="load">${I(MI.load)}<span>${esc(t('bLoad'))}</span></button></div>`)
      + `<section>${seg('rot', [[true, 'on'], [false, 'off']]).replace('<div class="bpSeg">', `<div class="bpSeg"><span class="lbl">${esc(t('bRot'))}</span>`)}</section>` : '') +
    (m === 'biome' ? sec('bBiome', `<div class="bpSeg wrap bio">${biomeList().map(id => `<button data-bk="biome" data-id="${id}"${b.biome === id ? ' class="on"' : ''}><span>${esc(biomeName(id))}</span></button>`).join('')}</div>`) : '') +
    `<section class="bpRs">${ranges(b).map(rng).join('')}</section>` +
    (usesBlocks ? sec('bMix', `<div class="bpMix">${b.mix.map(([n, w], i) => `<div class="bpBlk" data-n="${esc(n)}"><button data-bk="w" data-i="${i}" title="${esc(mc.nameOf(n))}"><img alt=""><em>×${w}</em></button><button class="x" data-bk="rm" data-i="${i}" aria-label="remove">✕</button></div>`).join('')}<button class="bpAdd" data-bk="addmix"${st.cur ? '' : ' disabled'} title="${esc(st.cur ? mc.nameOf(st.cur) : t('bHand'))}">${st.cur ? `<img alt="" data-n="${esc(st.cur)}">` : ''}${I(MI.plus)}</button></div><small>${esc(t('bMixH'))}</small>`) : '') +
    `<small class="bpTip">${esc(t('bH'))}</small></div>`;
}
function miniHTML() {
  const b = st.brush;
  return `<button class="bpGrab" data-bk="kexpand" aria-label="expand"></button><div class="bpMini"><button class="bpIco" data-bk="expand" aria-label="expand">${I(iconOf(b))}</button>
    <div class="bpNm"><b>${esc(brushName(b))}</b><span>${esc(modeName(b))}</span></div>
    <div class="bpVals">${ranges(b).map(([k, l]) => `<button class="bpV" data-v="${k}"><small>${esc(t(l))}</small><b data-out="${k}">${show(k, b[k] as number)}</b></button>`).join('')}</div></div>
    <div class="bpSl" hidden></div>`;
}
// перерисовать то, что сейчас открыто (полный или мини); ввод с клавиатуры не трогаем
function render(enter = false) {
  if (editK) return;
  const top = full ? bp.querySelector('.bpScroll')?.scrollTop || 0 : 0;
  sig = JSON.stringify(st.brush) + full + st.cur; lastMode = st.brush.mode;
  bp.classList.toggle('mini', !full);
  bp.innerHTML = full ? `<div class="bpScroll">${fullHTML(enter)}</div>` : miniHTML();
  for (const im of bp.querySelectorAll<HTMLImageElement>('.bpBlk img, .bpAdd img')) { const n = im.dataset.n || im.closest<HTMLElement>('.bpBlk').dataset.n; icon(n).then(u => im.src = u); }
  if (pop) bp.querySelector(pop)?.classList.add('pop'); pop = '';
  if (full) bp.querySelector('.bpScroll').scrollTop = top;
}
// кисть выбрана — мини-полоса на месте капсулы; другой инструмент — прячется
export function syncBrush() {
  if (!/brush|break/.test(st.tool)) return closeBrush(); // «Ломать» — та же кисть: размер и форма нужны и там
  if (bp.hidden || bp.classList.contains('out')) { full = false; bp.classList.remove('out'); bp.style.height = ''; render(); bp.hidden = false; document.body.classList.add('bpOn'); return; }
  if (!anim && sig !== JSON.stringify(st.brush) + full + st.cur) render();
}
export function closeBrush() {
  if (bp.hidden || bp.classList.contains('out')) return;
  endEdit(); bp.classList.add('out'); document.body.classList.remove('bpOn');
  later(220, () => { if (bp.classList.contains('out')) { bp.hidden = true; bp.style.height = ''; } });
}
// плавно сменить высоту (полный ⇄ мини): from → to, потом done
function morph(to: number, done?: () => void) {
  anim = true; bp.style.transition = 'height .3s cubic-bezier(.3,1.15,.5,1)'; bp.style.height = to + 'px';
  later(300, () => { bp.style.transition = ''; anim = false; done?.(); });
}
function collapse() {
  closeSl(); bp.style.height = bp.offsetHeight + 'px'; bp.classList.add('shrink'); void bp.offsetHeight;
  morph(MINI_H, () => { full = false; bp.classList.remove('shrink'); render(); bp.style.height = ''; bp.querySelector('.bpMini')?.classList.add('fade'); });
}
// высота полного вида (как он встанет сам, не больше max-height)
function fullHeight() { const h = bp.style.height; bp.style.height = ''; const r = bp.offsetHeight; bp.style.height = h; return r; }
function expand(enter = true) {
  closeSl(); const h0 = bp.offsetHeight; full = true; render(enter); const to = fullHeight();
  bp.style.height = h0 + 'px'; void bp.offsetHeight; morph(to, () => bp.style.height = '');
}
function saveBrush(again = true) {
  myBrushes = myBrushes.map(m => m.id === st.brush.id ? { ...st.brush, mix: [...st.brush.mix] } : m); // своя кисть запоминает правки сразу
  store.set('mfb-brushes', JSON.stringify(myBrushes)); store.set('mfb-brush', JSON.stringify(st.brush));
  if (again) render(st.brush.mode !== lastMode); else sig = JSON.stringify(st.brush) + full + st.cur;
  ui();
}
bp.onclick = e => {
  if (Date.now() < noClick) return;
  const el = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!el) return;
  if (el.classList.contains('bpV')) return chip(el);
  const k = el.dataset.bk, b = st.brush;
  if (k === 'collapse') return collapse();
  if (k === 'expand' || (k === 'kexpand' && !e.detail)) return expand(); // полоску мини раскрывают жестом вверх; тап — ничего, Enter с клавиатуры — раскрыть
  if (k === 'pick') { st.brush = { ...[...BRUSHES, ...myBrushes][+el.dataset.i] }; st.brush.mix = [...st.brush.mix]; pop = `[data-bk="pick"][data-i="${el.dataset.i}"]`; }
  if (k === 'set') { const v = el.getAttribute('data-v'); (b as any)[el.dataset.k] = v === 'true' ? true : v === 'false' ? false : v; pop = `[data-k="${el.dataset.k}"][data-v="${v}"]`; }
  if (k === 'stamp') b.stamp = el.dataset.id;
  if (k === 'biome') b.biome = el.dataset.id;
  if (k === 'load') return $('stampFile').click();
  if (k === 'addmix' && st.cur) { const i = b.mix.findIndex(m => m[0] === st.cur); if (i < 0) b.mix = [...b.mix, [st.cur, 1]]; else b.mix[i] = [st.cur, b.mix[i][1] + 1]; pop = `.bpBlk[data-n="${CSS.escape(st.cur)}"] em`; }
  if (k === 'w') { const i = +el.dataset.i, ws = [1, 2, 3, 5, 10]; b.mix[i] = [b.mix[i][0], ws[(ws.indexOf(b.mix[i][1]) + 1) % ws.length]]; pop = `[data-bk="w"][data-i="${i}"] em`; } // доля: 1→2→3→5→10→1
  if (k === 'rm') b.mix = b.mix.filter((_, i) => i !== +el.dataset.i);
  if (k === 'save') { const name = prompt(t('bName'), brushName(b))?.trim(); if (!name) return; st.brush = { ...b, mix: [...b.mix], id: 'my' + Date.now(), name }; myBrushes.push({ ...st.brush, mix: [...st.brush.mix] }); }
  if (k === 'del') { myBrushes = myBrushes.filter(m => m.id !== b.id); st.brush = { ...BRUSHES[0], mix: [] }; }
  saveBrush();
};

// ─── мини: числа ─────────────────────────────────────────────────────────
// тап по числу — над полосой ползунок; двойной тап — ввод с клавиатуры (полоса поднимается над ней);
// пока клавиатура открыта, тап по другому числу — сразу его ввод; Enter — всё прячется, полоса на место
let slK = '', lastTap = { k: '', t: 0 }, editK = '', editEnd = 0;
const rangeOf = (k: string) => ranges(st.brush).find(r => r[0] === k);
function closeSl() { slK = ''; const s = bp.querySelector<HTMLElement>('.bpSl'); if (s) s.hidden = true; bp.querySelectorAll('.bpV.on').forEach(x => x.classList.remove('on')); }
function chip(el: HTMLElement) {
  const k = el.dataset.v, now = Date.now();
  if (editK || now < editEnd) return startEdit(k); // клавиатура открыта (или только что закрылась от этого же тапа) — сразу ввод
  if (lastTap.k === k && now - lastTap.t < 350) { lastTap.k = ''; return startEdit(k); }
  lastTap = { k, t: now };
  if (slK === k) return closeSl();
  closeSl(); slK = k; el.classList.add('on');
  const s = bp.querySelector<HTMLElement>('.bpSl'); s.innerHTML = rng(rangeOf(k)); s.hidden = false;
}
function startEdit(k: string) {
  closeSl(); commitEdit();
  const r = rangeOf(k), b = bp.querySelector(`.bpV[data-v="${k}"] b`); if (!r || !b) return;
  editK = k; bp.classList.add('kb'); document.body.classList.add('kbEdit'); kbMove();
  const noise = k === 'noise', inp = document.createElement('input');
  Object.assign(inp, { type: 'number', inputMode: noise ? 'numeric' : 'decimal', enterKeyHint: 'done', min: String(noise ? 0 : r[2]), max: String(noise ? 100 : r[3]), step: String(noise ? 10 : r[4]), value: String(noise ? Math.round((st.brush[k] as number) * 100) : st.brush[k]) });
  inp.className = 'bpIn'; b.replaceWith(inp); inp.focus(); inp.select();
  inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); endEdit(); } };
  inp.onblur = () => { if (editK !== k) return; commitEdit(); editEnd = Date.now() + 350; later(0, () => setTimeout(() => { if (!editK) { bp.classList.remove('kb'); document.body.classList.remove('kbEdit'); bp.style.bottom = ''; render(); } }, 350)); };
}
function commitEdit() {
  const inp = bp.querySelector<HTMLInputElement>('.bpIn'); if (!inp || !editK) return;
  const k = editK, r = rangeOf(k), n = parseFloat(inp.value.replace(',', '.')); editK = ''; // до замены: убранное поле «теряет фокус» — второй раз не сохранять
  if (r && isFinite(n)) {
    let v = k === 'noise' ? n / 100 : n; v = Math.min(r[3], Math.max(r[2], v)); v = +(r[2] + Math.round((v - r[2]) / r[4]) * r[4]).toFixed(2);
    (st.brush as any)[k] = v; saveBrush(false);
  }
  const b = document.createElement('b'); b.dataset.out = k; b.textContent = show(k, st.brush[k] as number); inp.replaceWith(b);
}
function endEdit() { if (!editK) return; commitEdit(); editEnd = 0; (document.activeElement as HTMLElement)?.blur?.(); bp.classList.remove('kb'); document.body.classList.remove('kbEdit'); bp.style.bottom = ''; render(); }
// клавиатура телефона закрывает пол-экрана: полоса едет над ней (visualViewport — видимая часть экрана)
const vv = window.visualViewport;
vv?.addEventListener('resize', kbMove); vv?.addEventListener('scroll', kbMove);
// вплотную к клавиатуре: кнопки и хотбар под полосой на это время прячутся (иначе между полосой и клавиатурой — пустое место)
function kbMove() { if (!bp.classList.contains('kb')) return; const kb = vv ? innerHeight - vv.height - vv.offsetTop : 0; bp.style.bottom = (kb > 40 ? kb : 0) + 6 + 'px'; }
// тап мимо полосы — ползунок над ней закрывается
addEventListener('pointerdown', e => { if (slK && !bp.contains(e.target as Node)) closeSl(); }, true);

// ─── жесты: полный тянешь за шапку вниз — он «втягивается» сверху в мини-полосу; мини тянешь за полоску вверх — раскрывается
let drag: { id: number, y0: number, t0: number, h0: number, to: number, dy: number, grab: boolean, up: boolean, wait: boolean } | null = null, noClick = 0;
bp.addEventListener('pointerdown', e => {
  const tg = e.target as HTMLElement, b = tg.closest('button');
  if (anim || editK) return;
  // полный — тянешь за шапку; мини — только за полоску сверху
  if (full ? !tg.closest('.bpHead') || (b && !b.classList.contains('bpGrab')) : !b?.classList.contains('bpGrab')) return;
  e.preventDefault(); bp.setPointerCapture(e.pointerId); // захват до перерисовки: полоска из мини сейчас пропадёт, а палец должен остаться «на панели»
  const h0 = bp.offsetHeight;
  // мини: полный вид подставляем, только когда палец реально пошёл вверх — просто нажал полоску, ничего не мигает
  drag = { id: e.pointerId, y0: e.clientY, t0: performance.now(), h0, to: MINI_H, dy: 0, grab: !!b, up: !full, wait: !full };
  if (full) { bp.style.height = h0 + 'px'; bp.classList.add('shrink'); }
});
bp.addEventListener('pointermove', e => {
  if (drag?.id !== e.pointerId) return;
  drag.dy = e.clientY - drag.y0;
  if (drag.wait) { if (drag.dy > -6) return; drag.wait = false; closeSl(); full = true; render(false); drag.to = fullHeight(); bp.style.height = drag.h0 + 'px'; bp.classList.add('shrink'); }
  const { h0, to, up } = drag;
  bp.style.height = (up ? Math.min(to, Math.max(h0, h0 - drag.dy)) : Math.max(MINI_H, Math.min(h0, h0 - drag.dy))) + 'px';
});
const endDrag = (e: PointerEvent) => {
  if (drag?.id !== e.pointerId) return; const { dy, t0, h0, to, grab, up, wait } = drag; drag = null; bp.classList.remove('shrink');
  if (wait) { if (Math.abs(dy) > 4) noClick = Date.now() + 300; return; } // так и не потянул вверх — мини остаётся как была
  const moved = Math.abs(dy) > 4, v = -dy / Math.max(1, performance.now() - t0); if (moved) noClick = Date.now() + 300;
  if (up) { // из мини: потянул вверх (или тапнул полоску) — раскрыть; мало — обратно в мини
    if (-dy > 50 || v > .5) morph(to, () => bp.style.height = '');
    else { bp.classList.add('shrink'); morph(MINI_H, () => { full = false; bp.classList.remove('shrink'); render(); bp.style.height = ''; }); }
    return;
  }
  if ((grab && !moved) || dy > 90 || v < -.6) return collapse();
  morph(h0, () => bp.style.height = '');
};
bp.addEventListener('pointerup', endDrag); bp.addEventListener('pointercancel', endDrag);
// ползунки: число и заливка — сразу, кисть запоминается, когда отпустил
bp.addEventListener('input', e => {
  const r = e.target as HTMLInputElement, k = r.dataset.rk; if (!k) return;
  (st.brush as any)[k] = +r.value; r.style.setProperty('--p', (+r.value - +r.min) / (+r.max - +r.min) * 100 + '%');
  bp.querySelectorAll(`[data-out="${k}"]`).forEach(o => o.textContent = show(k, +r.value));
});
bp.addEventListener('change', e => { if ((e.target as HTMLInputElement).dataset.rk) saveBrush(false); });

$('newB').onclick = () => { menu.hidden = true; showTpl(); };
