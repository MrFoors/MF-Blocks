// Что есть в настройках: строки, разделы, пояснения. Без отрисовки — ими же пользуется главное меню
import { VERSIONS } from '../../core/assets/mc.ts';
import { anisoNow, distSolo, gfx, rainFar, simNow, vignOn, type Gfx } from '../../render/gfx.ts';
import { st } from '../state.ts';
import { version } from '../text.ts';

// тема и графика: каждый подстраивает под своё устройство (слабый телефон — быстрее, ПК — качество)
/** наборы игры (GraphicsPreset.apply): «Быстро», «Детально», «Превосходно»; на телефоне дальность меньше. Наше (res, shadow, deco) — заодно, но на название набора не влияет */
const near = matchMedia('(pointer:coarse)').matches, set = (chunks: number, sim: number, o: Partial<Gfx>): Partial<Gfx> => ({ dist: chunks * 16, sim, ...o });
export const PRESETS: Record<string, Partial<Gfx>> = {
  fast: set(8, near ? 5 : 6, { blend: 1, ao: false, shades: false, clouds: 'fast', parts: 'less', mips: 2, beasts: .75, blur: 2, cloudFar: 32, rain: 5, aniso: 1, leaves: 'fast' }),
  fancy: set(near ? 10 : 16, near ? 5 : 12, { blend: 2, ao: true, shades: true, clouds: true, parts: 'all', mips: 4, beasts: 1, blur: 5, cloudFar: near ? 40 : 64, rain: 10, aniso: near ? 1 : 4 /* RGSS у нас нет */, leaves: 'own' }),
  fabulous: set(near ? 16 : 32, near ? 8 : 12, { blend: 2, ao: true, shades: true, clouds: true, parts: 'all', mips: 4, beasts: 1.25, blur: 5, cloudFar: 128, rain: 10, aniso: 4, leaves: 'own' }) };
const OURS: Record<string, Partial<Gfx>> = { fast: { res: .75, shadow: 'off', deco: 'near' }, fancy: { res: 0, shadow: 'auto', deco: 'near' }, fabulous: { res: 1, shadow: 'on', deco: 'all' } };
/** какой набор сейчас; свои значения — custom */
export const presetNow = () => Object.entries(PRESETS).find(([, p]) => Object.entries(p).every(([k, v]) => k === 'leaves' ? (gfx.leaves === 'fast') === (v === 'fast') : (k === 'dist' ? distSolo() : k === 'sim' ? simNow() : k === 'aniso' ? anisoNow() : k === 'rain' ? rainFar() : gfx[k] ?? FRESH[k]) === v))?.[0] ?? 'custom';
export const ROWS: [string, string, [any, string][]][] = [ // [название, что меняет, [значение, подпись][]]
  ['sLang', 'lang', [['ru', 'Русский'], ['uk', 'Українська'], ['en', 'English']]],
  ['sTheme', 'theme', [[true, 'dark'], [false, 'light']]],
  ['sVer', 'ver', VERSIONS.map(v => [v, v])],
  ['sRes', 'res', [[0, 'auto'], [1, '100%'], [.75, '75%'], [.5, '50%']]],
  ['sShadow', 'shadow', [['auto', 'auto'], ['on', 'on'], ['off', 'off']]],
  ['sDeco', 'deco', [['near', 'hide'], ['all', 'show']]],
  ['sDyn', 'dyn', [[true, 'on'], [false, 'off']]],
  ['sLeaves', 'leaves', [['fast', 'lFast'], ['own', 'lOwn'], ['pack', 'lPack']]],
  ['sGui', 'gui', [[0, 'auto']]], // номера — сколько влезает: scale.ts, choices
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
  ['sTime', 'time', [['morning', 'nMorn'], ['noon', 'nNoon'], ['evening', 'nEve'], ['night', 'nNight'], ['midnight', 'nMid']]], // часы мира — вперёд, до этого времени
  ['sCycle', 'cycle', [[true, 'on'], [false, 'off']]],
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
export const HINT = { light: 'sLightH', glow: 'sGlowH', gui: 'sGuiH', ver: 'sVerH', leaves: 'sLeavesH', dyn: 'sDynH', grav: 'sGravH', drops: 'sDropsH', flow: 'sFlowH', fire: 'sFireH', dragon: 'sDragonH', grow: 'sGrowH', weather: 'sWeatherH', turns: 'sTurnsH', time: 'sTimeH', cycle: 'sCycleH', mode: 'sModeH', diff: 'sDiffH', skin: 'sSkinH', skin3d: 'sSkin3dH' };
/** набор графики; листву из пака не трогает */
export const preset = (k: string) => { const { leaves, ...p } = PRESETS[k] ?? {}; if (!leaves) return; Object.assign(gfx, p, OURS[k]); if (leaves === 'fast') gfx.leaves = 'fast'; else if (gfx.leaves === 'fast') gfx.leaves = 'own'; };
/** значение, пока игрок ничего не выбрал */
const FRESH: Partial<Gfx> = { limit: 260, idle: 'afk', gamma: .5, blend: 2, ao: true, shades: true, clouds: true, parts: 'all', mips: 4, beasts: 1, blur: 5, cloudFar: 40, fadeIn: 1.8, atk: 'cross', savei: true };
/** запомнить выбор: строка экрана → поле настроек */
export function put(key: string, v: any) {
  if (key === 'pre') preset(v); else if (key === 'cutout') gfx.leaves = v ? gfx.leaves === 'pack' ? 'pack' : 'own' : 'fast'; else if (key === 'filter') gfx.aniso = v ? 4 : 1; else if (key === 'anis') gfx.aniso = v; else gfx[key] = v;
}
/** что выбрано, если мир не открыт */
export const plain = (key: string): unknown => key === 'pre' ? presetNow() : key === 'fov' ? gfx.fov ?? 70 : key === 'theme' ? st.dark : key === 'lang' ? st.lang : key === 'ver' ? version : /^(cycle|turns|light|glow)$/.test(key) ? gfx[key] !== false : key === 'cutout' ? gfx.leaves !== 'fast' : key === 'filter' ? anisoNow() > 1 : key === 'anis' ? Math.max(2, anisoNow()) : key === 'sim' ? simNow() : key === 'dist' ? distSolo() : key === 'vign' ? vignOn() : key === 'rain' ? rainFar() : key === 'dragon' ? !!gfx.dragon : gfx[key] ?? FRESH[key];
