import { fixBrush, type Brush } from '../editor/brush.ts';
import type { WorldOpts } from '../core/world/opts.ts';
import type { Dim } from '../core/worldgen/dims.ts';
import { lava } from '../core/world/fluid.ts';
import type { RuleSet } from '../core/world/rules.ts';
// Общее состояние, которое меняют из разных файлов (импортированную let-переменную снаружи не перезаписать).
// localStorage может быть недоступен (приватный режим) — тогда просто не помним
const ls = { get(k){ try { return localStorage.getItem(k); } catch { return null; } }, set(k,v){ try { localStorage.setItem(k,v); } catch {} } };
// ─── ОДИНОЧНЫЙ МИР (docs/worldgen.md, раздел 4) ──────────────────────────
// Открыт адресом ?world=номер; без него — редактор, как всегда. Список миров общий, а то, что относится к самому миру (блоки, инвентарь, жизнь,
// место игрока), лежит отдельно: у редактора — под старыми именами, у мира — с его номером
export type SoloWorld = { id: string, name: string, seed: string, size: number, t: number, /** версия генерации бесконечного мира; нет — прежний мир с краями */ gen?: number, /** режим и сложность — свои у каждого мира; нет — мир создан раньше, возьмёт общие при входе (render/gfx.ts) */ mode?: string, diff?: number, /** хардкор: одна жизнь */ hard?: boolean, /** жизнь кончилась */ over?: boolean, /** команды запрещены — false; нет — разрешены (мир создан раньше) */ cmds?: boolean,
  /** правила игры — только изменённые (core/world/rules.ts) */ rules?: RuleSet, /** погода, когда сама не меняется */ sky?: 'clear' | 'rain' | 'storm', /** вкладка «Мир» при создании (core/world/opts.ts) */ opts?: WorldOpts };
export const soloList = (): SoloWorld[] => { try { const l = JSON.parse(ls.get('mfb-worlds')); return Array.isArray(l) ? l : []; } catch { return []; } };
export const soloSave = (l: SoloWorld[]) => ls.set('mfb-worlds', JSON.stringify(l));
/** какой мир открыт — из адреса */ const here = (): SoloWorld | null => { const id = new URLSearchParams(location.search).get('world'); return id && soloList().find(w => w.id === id) || null; };
/** открытый одиночный мир; null — редактор (мира с таким номером нет — тоже). Меняется один раз: из главного меню вошли в мир (openHere) */
export let SOLO: SoloWorld | null = here();
const OWN = new Set(['mfb-world', 'mfb-flow', 'mfb-cam', 'mfb-inv', 'mfb-hotbar', 'mfb-life', 'mfb-proj', 'mfb-images', 'mfb-pos', 'mfb-made', 'mfb-spawn', 'mfb-gen', /* куски с правками: у них свои записи (tiles.ts) */ 'mfb-edits']);
const bare = () => { if (SOLO && !SOLO.gen && !ls.get('mfb-made@' + SOLO.id)) { SOLO.gen = 1; soloSave(soloList().map(w => w.id === SOLO!.id ? SOLO! : w)); } }; bare(); // мир с краями так и не создали — будет без краёв
/** поменять что-то у открытого мира и записать */
export const soloPatch = (p: Partial<SoloWorld>) => { if (!SOLO) return; Object.assign(SOLO, p); soloSave(soloList().map(w => w.id === SOLO!.id ? { ...w, ...p } : w)); };
/** имя записи мира в localStorage */
export const soloKey = (k: string, id: string) => k + '@' + id;
export const soloKeys = (id: string) => [...OWN].map(k => soloKey(k, id));
/** измерение, где сейчас игрок: открыт один мир из трёх, остальные стоят — как в игре без игроков. Имя — то же, что у генерации */
export type { Dim }; export const DIMENSIONS: Dim[] = ['overworld', 'the_nether', 'the_end'];
/** у каждого измерения свои: куски с правками, созданная земля, «мир уже был» */ const PER = ['mfb-edits', 'mfb-gen', 'mfb-made'];
export const dimKey = (k: string, d: Dim) => d === 'overworld' ? k : k + '~' + d;
OWN.add('mfb-dim'); /** вышел из портала, а место ещё не нашли (gate.ts) */ OWN.add('mfb-gate'); /** титры уже были (seenCredits) */ OWN.add('mfb-credits'); for (const d of DIMENSIONS) for (const k of PER) OWN.add(dimKey(k, d));
const dimHere = (): Dim => (SOLO?.gen && DIMENSIONS.find(d => d === ls.get(soloKey('mfb-dim', SOLO!.id)))) || 'overworld';
export let DIM: Dim = dimHere();
const own = (k: string) => { if (!SOLO || !OWN.has(k)) return k; return soloKey(PER.includes(k) ? dimKey(k, DIM) : k, SOLO.id); };
/** другое измерение открытого мира; зовут только через save.ts: у него адрес записей */ export const setDim = (d: Dim) => { DIM = d; lavaPush(); store.set('mfb-dim', d); }; /** лава в Незере сильнее сносит и игрока */ const lavaPush = () => { lava.push = DIM === 'the_nether' ? .007 : .0023333333333333335; }; lavaPush();
OWN.add('mfb-bed'); // точка возрождения (bed.ts)
/** достижения; откуда ушёл в Незер (feats.ts) */ OWN.add('mfb-feats'); OWN.add('mfb-hell-from');
/** статистика (stats.ts) */ OWN.add('mfb-stats'); /** открытые рецепты (recipes.ts) */ OWN.add('mfb-recipes'); OWN.add('mfb-icon'); // картинка мира в списке (ui/solo.ts)
const night = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
/** тема окон: светлая, тёмная или как на устройстве — по умолчанию (решено пользователем 2027-01-02) */ export const themeNow = () => store.get('mfb-theme') || 'auto';
const darkNow = () => themeNow() === 'auto' ? night?.matches ?? true : themeNow() === 'dark';
export const store = { get: (k: string) => ls.get(own(k)), set: (k: string, v) => ls.set(own(k), v) };
const nav = (navigator.language || 'en').slice(0, 2);
const bar = (): string[] => { try { const h = JSON.parse(store.get('mfb-hotbar')); if (h?.length === 9) return h; if (h?.length === 8) return [...h, '']; } catch {} if (SOLO) return Array(9).fill(''); return ['stone_bricks','oak_planks','oak_log','glass','oak_stairs','oak_slab','oak_fence','torch','lantern']; };
export const st = {
  /** пауза: с какого мига (performance.now); 0 — игра идёт */ paused: 0, /** сколько мс всего простояли */ stood: 0, /** при паузе рисовать кадры до этого мига */ redraw: 0,
  stream: null as null | { name: string, y0: number, edited: number[] }, // открыт весь мир Minecraft (editor/stream.ts)
  rebuilt: false, // была пересборка в эту секунду (для авто-чёткости)
  lang: store.get('mfb-lang') || (nav === 'uk' ? 'uk' : nav === 'ru' ? 'ru' : 'en'),
  undoN: 0, redoN: 0, // сколько шагов отмены / возврата (историю хранит ядро, src/server/core.ts)
  tool: 'brush',
  cutY: Infinity,
  rep: false,
  hotbar: bar(),
  slot: 0,
  cur: '' as string,
  recent: (() => { try { return JSON.parse(store.get('mfb-recent')) || []; } catch { return []; } })(),
  allDirty: true,
  down: null,
  dark: darkNow(),
  ruler: null,
  sel: null,
  brush: (() => { try { return fixBrush(JSON.parse(store.get('mfb-brush'))); } catch { return fixBrush(null); } })() as Brush, // текущая кисть (копия, её крутят в настройках кисти)
};
st.cur = st.hotbar[0];
/** выбрать тему окон */
export const setTheme = (v: string) => { store.set('mfb-theme', v); st.dark = darkNow(); document.documentElement.classList.toggle('light', !st.dark); };
/** на устройстве сменили тему, а у нас «как на устройстве»: перекрасить сразу */
export const onTheme = (f: () => void) => night?.addEventListener('change', () => { if (themeNow() !== 'auto') return; setTheme('auto'); f(); });
/** адрес сменился без перезагрузки страницы (title.ts): взять мир и то, что хранится у него */
export function openHere() { SOLO = here(); bare(); DIM = dimHere(); lavaPush(); st.hotbar = bar(); st.cur = st.hotbar[0]; }
/** часы игры на странице: на паузе стоят, после неё не прыгают */
export const gameNow = () => (st.paused || performance.now()) - st.stood;
