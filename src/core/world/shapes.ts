// Формы блоков для правил мира (опора, грани): столкновения из collision.ts, иначе — коробки модели блока.
// Модели собирает core/assets/mc.ts и сообщает их сюда (setModels): само правило не знает ни о three.js, ни о браузере.
// На сервере без моделей формы пока неизвестны — правила считают такой блок целым (как и до загрузки модели в редакторе).
import { collisionOf } from './collision.ts';
import { info, sturdy } from './game.ts';
// Для блоков игры всё ниже — по данным игры (game.ts: isFaceSturdy FULL/CENTER, getCollisionShape); модели и правила — для чужих блоков

export type Model = { boxes: number[][], full?: boolean };
let models: (state: string) => Model | undefined = () => undefined;
export const setModels = (f: (state: string) => Model | undefined) => { models = f; };
export const modelOf = (state: string) => models(state);
// тонкие блоки: ни одной целой грани и середина верха не закрыта (форма в игре — маленькая коробка или пустая). На них ничего не держится,
// даже если модель ещё не загружена (иначе «модель неизвестна — считаем опорой»: редстоун-факел вставал на редстоун-факел)
const THIN = /^minecraft:(([a-z]+_)?torch|([a-z_]+_)?wall_torch|(soul_|(waxed_)?((exposed|weathered|oxidized)_)?copper_)?lantern|redstone_wire|lever|[a-z_]+_button|([a-z_]+_)?rail|[a-z_]+_pressure_plate|([a-z_]+_)?candle)(\[|$)/;
export const thin = (state: string) => THIN.test(state);

// у блока целый верх (как isFaceSturdy(UP) в игре): полный блок, верхняя/двойная плита, перевёрнутая ступенька… — на него можно поставить дверь.
// Модель ещё не загружена — считаем целым (не мешаем строить)
export function sturdyTop(state: string | undefined) {
  if (!state) return false; const g = info(state); if (g) return sturdy(g, 'up');
  if (thin(state)) return false;
  const t = modelOf(state); if (!t) return true;
  return t.boxes.some((b: number[]) => b[4] >= .4999 && b[0] <= -.4999 && b[2] <= -.4999 && b[3] >= .4999 && b[5] >= .4999);
}

/** грань dir ('up' — верх, 'down' — низ) блока закрывает середину; модель ещё не загружена — считаем, что да */
export function centerSupport(state: string | undefined, dir: 'up' | 'down') {
  if (!state) return false; const g = info(state); if (g) return sturdy(g, dir, 'center'); // Block.canSupportCenter
  if (thin(state)) return false;
  const c = collisionOf(state), t = modelOf(state); if (!c && !t) return true;
  const e = 1 / 16;
  return (c ?? t.boxes).some((b: number[]) => (dir === 'up' ? b[4] >= .4999 : b[1] <= -.4999) && b[0] <= -e && b[3] >= e && b[2] <= -e && b[5] >= e);
}

export const FV: Record<string, number[]> = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
export const shapeOf = (state: string) => { const c = collisionOf(state), t = modelOf(state); return c ?? t?.boxes ?? null; };
/** грань dir блока целая (isFaceSturdy): коробки закрывают её всю; модель не загружена — да */
export function faceFull(state: string | undefined, dir: string) {
  if (!state) return false; const g = info(state); if (g) return sturdy(g, dir);
  if (thin(state)) return false; const bs = shapeOf(state); if (!bs) return true;
  const v = FV[dir], ax = v.findIndex(c => c !== 0), u = (ax + 1) % 3, w = (ax + 2) % 3, pos = v[ax] > 0;
  const f = bs.filter((b: number[]) => pos ? b[ax + 3] >= .4999 : b[ax] <= -.4999); if (!f.length) return false;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const p = -.5 + (i + .5) / 8, q = -.5 + (j + .5) / 8; if (!f.some((b: number[]) => b[u] <= p && p <= b[u + 3] && b[w] <= q && q <= b[w + 3])) return false; }
  return true;
}
