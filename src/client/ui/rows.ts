// Что есть в настройках: строки, разделы, пояснения. Без отрисовки — ими же пользуется главное меню
import { VERSIONS } from '../../core/assets/mc.ts';
import { gfx, rainFar, type Gfx } from '../../render/gfx.ts';
import { st } from '../state.ts';
import { version } from '../text.ts';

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
/** пояснения */
export const HINT = { aniso: 'sAnisoH', light: 'sLightH', glow: 'sGlowH', gui: 'sGuiH', dist: 'sDistH', ver: 'sVerH', leaves: 'sLeavesH', dyn: 'sDynH', grav: 'sGravH', drops: 'sDropsH', flow: 'sFlowH', fire: 'sFireH', dragon: 'sDragonH', grow: 'sGrowH', weather: 'sWeatherH', turns: 'sTurnsH', rain: 'sRainH', time: 'sTimeH', cycle: 'sCycleH', mode: 'sModeH', diff: 'sDiffH', skin: 'sSkinH', skin3d: 'sSkin3dH' };
/** набор «Сразу всё»: «Быстро» — простая листва, остальные возвращают пышную; листву из пака не трогают */
export const preset = (k: string) => { Object.assign(gfx, gfx.leaves === 'fast' && { leaves: 'own' }, PRESETS[k]); };
/** что выбрано, если мир не открыт */
export const plain = (key: string): unknown => key === 'fov' ? gfx.fov ?? 70 : key === 'theme' ? st.dark : key === 'lang' ? st.lang : key === 'ver' ? version : /^(cycle|turns|clouds|light|glow)$/.test(key) ? gfx[key] !== false : key === 'aniso' ? gfx.aniso ?? 0 : key === 'rain' ? rainFar() : key === 'dragon' ? !!gfx.dragon : gfx[key];
