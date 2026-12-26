// Окно стола картографа (CartographyTableMenu): карта и бумага — увеличить, пустая карта — копия, стеклянная панель — запереть. Без браузера.
// Новую картинку увеличенной и запертой даёт client/charts.ts, когда карту забрали (map_post_processing)
import { craft } from '../world/crafting.ts';
import { Menu, bare, boxMenu, type Inv, type It } from './inventory.ts';

const ID = 'minecraft:map_id', POST = 'minecraft:map_post_processing', PAPER = { id: 'minecraft:paper', count: 1 };
const isMap = (it: It) => (it.components as any)?.[ID] !== undefined, isMore = (it: It) => /^(paper|map|glass_pane)$/.test(bare(it.id));
/** можно ли увеличить — то же правило, что у рецепта верстака (extendable_maps, масштаб меньше 4) */
const grows = (it: It) => !!craft(Array.from({ length: 9 }, (_, i) => i === 4 ? { ...it, count: 1 } : PAPER));
/** что выйдет; lock — заперта ли карта (null — данных о ней нет) */
export function chartOut(map: It | null, more: It | null, lock: boolean | null): It | null {
  if (!map || !more || lock === null) return null; const k = bare(more.id), post = (v: string) => ({ ...map, count: 1, components: { ...map.components as object, [POST]: v } });
  return k === 'paper' ? !lock && grows(map) ? post('scale') : null : k === 'glass_pane' ? lock ? null : post('lock') : k === 'map' ? { ...map, count: 2 } : null;
}
export class Cartography {
  input: (It | null)[] = [null, null]; menu: Menu; private lock: (it: It) => boolean | null;
  constructor(inv: Inv, drop: (it: It) => void, lock: (it: It) => boolean | null, /** взял результат */ made: () => void) {
    this.lock = lock; const own = [isMap, isMore].map((ok, i) => ({ get: () => this.input[i], set: (v: It | null) => { this.input[i] = v; }, place: ok }));
    const result = { result: true, get: () => this.result, set: () => { }, take: () => { this.input = this.input.map(c => c && c.count > 1 ? { ...c, count: c.count - 1 } : null); made(); } };
    const { slots } = boxMenu(inv, [...own, result], null, drop); // 0 — карта, 1 — что к ней, 2 — результат, 3…29 — инвентарь, 30…38 — хотбар
    this.menu = new Menu(inv, slots, (i, it) => i === 2 ? [[3, 39, true]] : i < 2 ? [[3, 39]] : isMap(it) ? [[0, 1]] : isMore(it) ? [[1, 2]] : [i < 30 ? [30, 39] : [3, 30]], drop); // quickMoveStack
  }
  get result() { return chartOut(this.input[0], this.input[1], this.input[0] && this.lock(this.input[0])); }
  close() { this.menu.close(this.input); }
}
