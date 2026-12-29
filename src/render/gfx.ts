// Настройки графики и игры — отдельно от отрисовки: главное меню меняет их, не поднимая видеокарту и ядро
import { SOLO, soloList, soloSave, store } from '../client/state.ts';

export type Gfx = { /** темнота и свет факелов в «Прогулке»; нет — включены */ light?: boolean, /** светят предметы в руках, на земле и горящие мобы; нет — включено */ glow?: boolean, dist: number, res: number, shadow: string, deco: string, /** поле зрения в игре; нет — 70 */ fov?: number, fps: boolean, anim: boolean, leaves: string, dyn: boolean, grav: boolean, flow: boolean, /** прежняя настройка «день / ночь» — для миров без часов */ night?: boolean, /** время идёт */ cycle?: boolean, clouds?: boolean, /** сглаживание картинок под углом: 1 — нет, 4, 8; 0 — само: на телефоне нет, на компьютере 8 (texarr.ts) */ aniso?: number, /** не успевает на 60 — ровно 30 (even.ts) */ even?: boolean, fire: boolean, /** дракон ломает блоки */ dragon?: boolean, grow: number, /** погода меняется сама (одиночный мир); нет — включено */ turns?: boolean, /** на сколько блоков вокруг видно дождь; 0 — не рисовать, нет — само */ rain?: number, /** storm — гроза */ weather: boolean | 'storm', /** громкость 0…1 */ vol: number, drops: boolean, gui: number, mode: string, diff: number, skin: string, arms: string, skin3d: boolean }; // mode — режим прогулки: creative / survival // gui — масштаб интерфейса, как в игре (0 — авто)
export const gfx: Gfx = { dist: 0, res: 0, shadow: 'auto', deco: 'near', fps: true, anim: true, leaves: 'near', dyn: true, grav: true, flow: true, fire: true, grow: 3, weather: false, vol: 1, drops: false, gui: 0, mode: 'creative', diff: 2, skin: 'steve', arms: 'wide', skin3d: true, even: false, ...(() => { try { return JSON.parse(store.get('mfb-gfx')); } catch { return null; } })() };
if (!['own', 'pack', 'fast'].includes(gfx.leaves)) gfx.leaves = 'own'; // было «вкл» и «рядом»: своя листва — по умолчанию (решено пользователем 2026-12-26)
// режим и сложность одиночного мира — в списке миров, а общие (mfb-gfx) остаются редактору: сменил режим в одном мире — другие прежние
const common = { mode: gfx.mode, diff: gfx.diff };
if (SOLO) { gfx.mode = SOLO.mode ??= gfx.mode; gfx.diff = SOLO.diff ??= gfx.diff; }
/** запомнить настройки */
export function saveGfx() {
  if (!SOLO) return store.set('mfb-gfx', JSON.stringify(gfx));
  store.set('mfb-gfx', JSON.stringify({ ...gfx, ...common })); SOLO.mode = gfx.mode; SOLO.diff = gfx.diff; soloSave(soloList().map(w => w.id === SOLO!.id ? { ...w, mode: gfx.mode, diff: gfx.diff } : w));
}
if (SOLO) saveGfx();
/** на сколько блоков вокруг видно осадки; 0 — выключены */
export const rainFar = () => gfx.rain ?? (matchMedia('(pointer:coarse)').matches ? 5 : 10);
