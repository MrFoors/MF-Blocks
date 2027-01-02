// Настройки графики и игры — отдельно от отрисовки: главное меню меняет их, не поднимая видеокарту и ядро
import { SOLO, soloPatch, store } from '../client/state.ts';
import { changed, ruleOf, type Rule, type RuleSet } from '../core/world/rules.ts';

export type Gfx = { /** свои места кнопок на телефоне (client/pad.ts) */ pad?: import('../client/pad.ts').Pads, /** свои клавиши (client/keys.ts) */ keys?: Record<string, string>, /** чувствительность мыши, %; нет — 100. Колесо: −200…100; нет — 0 */ sens?: number, wheel?: number, wheelStep?: boolean, invX?: boolean, invY?: boolean, /** нажал — держится: красться (нет — на телефоне да), бежать, бить, использовать */ sneakT?: boolean, sprintT?: boolean, attackT?: boolean, useT?: boolean, /** двойное W — бег: за сколько тиков; нет — 7, 0 — выключен */ sprintWin?: number, /** автопрыжок; нет — выключен, как в Java */ autoJump?: boolean, /** громкость музыки 0…1; нет — 1. Как часто играет */ music?: number, /** остальные виды (client/soundKind.ts) 0…1; нет — 1 */ v_record?: number, v_weather?: number, v_block?: number, v_hostile?: number, v_neutral?: number, v_player?: number, v_ambient?: number, v_voice?: number, v_ui?: number, /** голос отдельного моба 0…1; нет — 1 */ [mob: `m_${string}`]: number | undefined, often?: 'default' | 'frequent' | 'constant', /** темнота и свет факелов в «Прогулке»; нет — включены */ light?: boolean, /** светят предметы в руках, на земле и горящие мобы; нет — включено */ glow?: boolean, dist: number, res: number, /** тени от солнца: в игре их нет */ sunShade?: boolean, deco: string, /** поле зрения в игре; нет — 70 */ fov?: number, fps: boolean, anim: boolean, /** листва: plain — как в Minecraft, вместе с тем, что дал ресурспак; own — свои веточки */ leaves: string, /** сквозь листву видно (cutoutLeaves) */ cutout?: boolean, dyn: boolean, grav: boolean, flow: boolean, /** прежняя настройка «день / ночь» — для миров без часов */ night?: boolean, /** время идёт */ cycle?: boolean, /** облака: fast — плоские */ clouds?: boolean | 'fast', /** предел кадров; 260 и нет — без предела */ limit?: number, /** без дела кадров меньше: afk — и когда игрок отошёл */ idle?: 'afk' | 'min', /** яркость 0…1; нет — .5 */ gamma?: number, /** цвет травы и воды — среднее по квадрату 2n+1; нет — 2 */ blend?: number, /** дальность симуляции, чанков */ sim?: number, /** тени в углах; нет — включены */ ao?: boolean, parts?: 'all' | 'less' | 'min', /** уровни уменьшенных картинок 0…4 */ mips?: number, /** дальность мобов, доля */ beasts?: number, /** размытие за окнами 0…10 */ blur?: number, /** дальность облаков, чанков; нет — 40 */ cloudFar?: number, /** проступание земли, с; нет — 1,8 */ fadeIn?: number, /** полоска перезарядки удара: у прицела, у хотбара, нет */ atk?: 'cross' | 'bar' | 'off', vign?: boolean, /** пятна теней под мобами и вещами; нет — включены */ shades?: boolean, /** надпись «Сохранение мира» */ savei?: boolean, /** сглаживание картинок под углом: 1 — нет, 4, 8; 0 — само: на телефоне нет, на компьютере 8 (texarr.ts) */ aniso?: number, /** не успевает на 60 — ровно 30 (even.ts) */ even?: boolean, fire: boolean, /** дракон ломает блоки */ dragon?: boolean, grow: number, /** погода меняется сама (одиночный мир); нет — включено */ turns?: boolean, /** на сколько блоков вокруг видно дождь; 0 — не рисовать, нет — само */ rain?: number, /** storm — гроза */ weather: boolean | 'storm', /** громкость 0…1 */ vol: number, drops: boolean, gui: number, mode: string, diff: number, skin: string, arms: string, skin3d: boolean }; // mode — режим прогулки: creative / survival // gui — масштаб интерфейса, как в игре (0 — авто)
// Наше (страница «MF-Blocks») у нового игрока выключено — как в Minecraft (решено пользователем 2027-01-02); кто играл раньше — у того остаётся, как было.
// Трава вдали на телефоне пока тает и по умолчанию: вся — дорого видеокарте
const before = (() => { try { return JSON.parse(store.get('mfb-gfx')); } catch { return null; } })();
export const gfx: Gfx = { dist: 0, res: 0, deco: globalThis.matchMedia?.('(pointer:coarse)').matches ? 'near' : 'all', glow: !!before, fps: true, anim: true, leaves: 'plain', dyn: true, grav: true, flow: true, fire: true, grow: 3, weather: false, vol: 1, drops: false, gui: 0, mode: 'creative', diff: 2, skin: 'steve', arms: 'wide', skin3d: false, even: false, ...before };
// просветы — настройка игры, веточки — наша; раньше это был один пункт, и «Просветы» включали пышную. Кто не выбирал заново — листва как в Minecraft (решено пользователем 2027-01-02)
if (typeof gfx.cutout !== 'boolean') { gfx.cutout = gfx.leaves !== 'fast'; gfx.leaves = 'plain'; }
if (!['plain', 'own'].includes(gfx.leaves)) gfx.leaves = 'plain';
/** какой собирать листву (mesh.ts): веточки и сквозные ли прорези */ export const leafLook = () => gfx.leaves + (gfx.cutout ? '*' : '');
// режим и сложность одиночного мира — в списке миров, а общие (mfb-gfx) остаются редактору: сменил режим в одном мире — другие прежние
let common = { mode: gfx.mode, diff: gfx.diff };
/** взять у мира его режим, сложность и правила: при запуске и когда вошли в мир из главного меню */
export function worldGfx() {
  common = { mode: gfx.mode, diff: gfx.diff }; if (!SOLO) return;
  gfx.mode = SOLO.mode ??= gfx.mode; gfx.diff = SOLO.diff ??= gfx.diff;
  // мир создан, когда правила были в общих настройках: забирает их себе — ничего не должно поменяться
  SOLO.rules ??= changed({ advance_time: gfx.cycle !== false, advance_weather: gfx.turns !== false, random_tick_speed: gfx.grow ?? 3, ...(gfx.fire === false ? { fire_spread_radius_around_player: 0 } : {}) }); SOLO.sky ??= gfx.weather === 'storm' ? 'storm' : gfx.weather ? 'rain' : 'clear';
  saveGfx();
}
/** правило открытого мира; в редакторе — как в игре по умолчанию (у него свои настройки) */
export const rule = (id: string) => ruleOf(SOLO?.rules, id);
export const setRule = (id: string, v: Rule) => soloPatch({ rules: changed({ ...SOLO?.rules, [id]: v } as RuleSet) });
/** игра открыта в двух вкладках: пишем только то, что сменили здесь. Раньше вторая записывала все свои настройки поверх, и выключенная музыка включалась снова (пользователь 2027-01-02) */
const saved = () => { try { return JSON.parse(store.get('mfb-gfx')) ?? {}; } catch { return {}; } }; let last: Record<string, unknown> = saved();
function write(now: Record<string, unknown>) { const all = saved(); for (const k of new Set([...Object.keys(last), ...Object.keys(now)])) if (JSON.stringify(last[k]) !== JSON.stringify(now[k])) all[k] = now[k]; last = { ...now }; store.set('mfb-gfx', JSON.stringify(all)); }
globalThis.addEventListener?.('storage', e => { if ((e as StorageEvent).key !== 'mfb-gfx') return; const s = saved(); for (const k of new Set(['vol', 'music', 'often', ...Object.keys({ ...gfx, ...s }).filter(k => /^[vm]_/.test(k))])) last[k] = (gfx as Record<string, unknown>)[k] = s[k] ?? gfx[k]; }); // громкость — сразу во всех вкладках
/** запомнить настройки */
export function saveGfx() {
  if (!SOLO) return write(gfx);
  write({ ...gfx, ...common }); soloPatch({ mode: gfx.mode, diff: gfx.diff, rules: SOLO.rules, sky: SOLO.sky });
}
worldGfx();
/** на сколько блоков вокруг видно осадки; 0 — выключены */
export const rainFar = () => gfx.rain ?? (matchMedia('(pointer:coarse)').matches ? 5 : 10);

// ─── ЧТО ДЕЙСТВУЕТ, ПОКА НЕ ВЫБРАНО ──────────────────────────────────────
const phone = () => matchMedia('(pointer:coarse)').matches;
/** дальность одиночного мира, блоков; у редактора 0 — без предела */ export const distSolo = () => gfx.dist || (phone() ? 128 : 160);
/** дальность симуляции, чанков 16×16 */ export const simNow = () => gfx.sim ?? (phone() ? 5 : 12);
/** чтений картинки под углом */ export const anisoNow = () => gfx.aniso || (phone() && gfx.res !== 1 ? 1 : 8);
export const vignOn = () => gfx.vign ?? !phone(); // картинка во весь экран поверх игры: телефону каждый слой — кадры
