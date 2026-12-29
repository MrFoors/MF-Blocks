// Что есть в настройках: строки, разделы, пояснения. Без отрисовки — ими же пользуется главное меню
import { VERSIONS, packName } from '../../core/assets/mc.ts';
import { gfx, type Gfx } from '../../render/gfx.ts';
import { st } from '../state.ts';
import { T, t } from '../text.ts';

// тема и графика: каждый подстраивает под своё устройство (слабый телефон — быстрее, ПК — качество)
export const PRESETS: Record<string, Partial<Gfx>> = { pFast: { dist: 128, res: .75, shadow: 'off', deco: 'near', leaves: 'fast' }, pBal: { dist: 0, res: 0, shadow: 'auto', deco: 'near' }, pHi: { dist: 0, res: 1, shadow: 'on', deco: 'all' } };
export const ROWS: [string, string, [any, string][]][] = [ // [название, что меняет, [значение, подпись][]]
  ['sLang', 'lang', [['ru', 'Русский'], ['uk', 'Українська'], ['en', 'English']]],
  ['sTheme', 'theme', [[true, 'dark'], [false, 'light']]],
  ['sVer', 'ver', VERSIONS.map(v => [v, v])],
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
export const GROUPS: [string, string[]][] = [['gGen', ['lang', 'theme', 'vol', 'ver', 'grav', 'drops', 'flow', 'fire', 'dragon', 'grow', 'weather', 'turns', 'time', 'cycle', 'mode', 'diff', 'skin', 'arms', 'skin3d']], ['gGfx', ['pre', 'dist', 'res', 'shadow', 'deco', 'leaves', 'clouds', 'rain', 'light', 'glow', 'aniso', 'even', 'dyn']], ['pkTitle', ['pack']], ['gUi', ['gui', 'fps', 'anim']]];
export const HINT = { aniso: 'sAnisoH', light: 'sLightH', glow: 'sGlowH', gui: 'sGuiH', dist: 'sDistH', ver: 'sVerH', leaves: 'sLeavesH', dyn: 'sDynH', grav: 'sGravH', drops: 'sDropsH', flow: 'sFlowH', fire: 'sFireH', dragon: 'sDragonH', grow: 'sGrowH', weather: 'sWeatherH', turns: 'sTurnsH', rain: 'sRainH', time: 'sTimeH', cycle: 'sCycleH', mode: 'sModeH', diff: 'sDiffH', skin: 'sSkinH', skin3d: 'sSkin3dH' };
export const CAT_ICON = {
  gGen: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  gGfx: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  pkTitle: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  gUi: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/>',
};

/** что сейчас выбрано в строке */ type Cur = (key: string) => unknown;
export const esc = (s: string) => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
export const head = (title: string) => `<div class="ph"><button data-back aria-label="${esc(t('back'))}">‹</button><b>${esc(title)}</b><button data-x aria-label="close">✕</button></div>`;
const presetNow = () => Object.entries(PRESETS).find(([, p]) => Object.entries(p).every(([k, v]) => gfx[k] === v))?.[0];
/** набор «Сразу всё»: «Быстро» — простая листва, остальные возвращают пышную; листву из пака не трогают */
export const preset = (k: string) => { Object.assign(gfx, gfx.leaves === 'fast' && { leaves: 'own' }, PRESETS[k]); };
/** что выбрано, если мир не открыт */
export const plain: Cur = key => key === 'theme' ? st.dark : key === 'lang' ? st.lang : /^(cycle|turns|clouds|light|glow)$/.test(key) ? gfx[key] !== false : key === 'aniso' ? gfx.aniso ?? 0 : gfx[key];
export function rowOf(key: string, cur: Cur, fill = (hint: string) => hint, only = (_v: any) => true) {
  if (key === 'pre') { const pre = presetNow();
    return `<div class="row"><span>${esc(t('sPreset'))}</span><div class="seg">${Object.keys(PRESETS).map(k => `<button data-pre="${k}"${k === pre ? ' class="on"' : ''}>${esc(t(k))}</button>`).join('')}</div></div>`; }
  if (key === 'pack') return `<div class="row"><button class="pkOpen" data-pk="open"><span>${esc(packName || t('packOff'))}</span><b>›</b></button><small>${esc(t('packH'))}</small></div>`;
  const r = ROWS.findIndex(x => x[1] === key), [name, , opts] = ROWS[r];
  return `<div class="row"><span>${esc(t(name))}</span><div class="seg${key === 'time' ? ' wrap g3' : ''}">${opts.map(([v, l], i) => !only(v) ? '' :
    `<button data-r="${r}" data-i="${i}"${cur(key) === v ? ' class="on"' : ''}>${esc(T[st.lang][l] ?? l)}</button>`).join('')}</div>${HINT[key] ? `<small>${esc(fill(t(HINT[key])))}</small>` : ''}</div>`;
}
// раздел в списке; под ним — что сейчас выбрано (коротко)
export const catHTML = (k: string, cur: Cur, skip = (_key: string) => false) => `<button class="catB" data-cat="${k}"><svg viewBox="0 0 24 24">${CAT_ICON[k]}</svg><span><b>${esc(t(k))}</b><small>${esc(catNow(k, cur, skip))}</small></span><i>›</i></button>`;
function catNow(g: string, cur: Cur, skip: (key: string) => boolean) {
  if (g === 'pkTitle') return packName || t('packOff');
  const keys = GROUPS.find(([k]) => k === g)![1], out: string[] = [];
  for (const key of keys) {
    if (skip(key)) continue; if (key === 'pre') { const pre = presetNow(); if (pre) out.push(t(pre)); continue; }
    const r = ROWS.find(x => x[1] === key); if (!r) continue;
    const o = r[2].find(([v]) => v === cur(key)); if (!o) continue;
    out.push(o[1] === 'on' || o[1] === 'off' ? t(r[0]) + (o[0] ? ' ✓' : ' ✗') : T[st.lang][o[1]] ?? o[1]); // вкл/выкл — «Счётчик FPS ✓», остальное — само значение
  }
  return out.slice(0, 4).join(' · ');
}
