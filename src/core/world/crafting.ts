// Рецепты верстака для крафтера (Э6) — как RecipeManager.getRecipeFor(CRAFTING): рецепты из игры (gen/items.ts: CRAFT) по порядку,
// первый подходящий. Сетка 3×3 обрезается до занятых клеток (CraftingInput.ofPositioned); рецепт с формой — та же ширина и высота,
// клетка за клеткой, можно зеркально (если форма не симметрична); без формы — столько же предметов, каждому свой ингредиент
// (StackedContents: подбор с возвратом). Ингредиент проверяет только предмет, не компоненты (Ingredient.test).
// Особые рецепты (фейерверки, покраска, копия книги, починка…) пока не крафтятся.
import { CRAFT, REMAINDER } from './gen/items.ts';

export type Slot = { id: string, count: number, components?: unknown } | null;
type Shaped = ['shaped', number, number, number[], string, number, unknown?];
type Shapeless = ['shapeless', number[], string, number, unknown?];
type Entry = Shaped | Shapeless | ['special', string];
const base = (id: string) => id.replace(/^minecraft:/, '');
let ING: Set<string>[] | null = null, SYM: boolean[] = [];
function prep() {
  if (ING) return; ING = (CRAFT.ing as string[][]).map(l => new Set(l));
  SYM = (CRAFT.list as Entry[]).map(e => { if (e[0] !== 'shaped') return false; const [, w, h, c] = e; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (c[x + y * w] !== c[w - 1 - x + y * w]) return false; return true; });
}
const test = (ing: number, s: Slot) => ing < 0 ? !s : !!s && ING![ing].has(base(s.id));

/** CraftingInput: обрезанная сетка (ширина, высота, клетки) и сколько в ней предметов */
function input(grid: Slot[]) {
  let l = 2, r = 0, t = 2, b = 0, n = 0;
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) if (grid[x + y * 3]) { n++; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  if (!n) return null;
  const w = r - l + 1, h = b - t + 1, cells: Slot[] = [];
  for (let y = t; y <= b; y++) for (let x = l; x <= r; x++) cells.push(grid[x + y * 3]);
  return { w, h, cells, n };
}
function shapeless(ings: number[], items: Slot[]) { // каждому предмету — свой ингредиент
  const used = new Array(ings.length).fill(false);
  const go = (i: number): boolean => { if (i === items.length) return true; for (let j = 0; j < ings.length; j++) if (!used[j] && test(ings[j], items[i])) { used[j] = true; if (go(i + 1)) return true; used[j] = false; } return false; };
  return go(0);
}
/** рецепт для сетки 3×3: результат и что остаётся (ведро от молока…), или null — не крафтится */
export function craft(grid: Slot[]): { result: { id: string, count: number, components?: unknown }, rest: Slot[] } | null {
  prep(); const inp = input(grid); if (!inp) return null;
  const list = CRAFT.list as Entry[];
  for (let i = 0; i < list.length; i++) {
    const e = list[i]; let ok = false, res: string, cnt: number, comp: unknown;
    if (e[0] === 'shaped') {
      const [, w, h, c] = e; [, , , , res, cnt, comp] = e;
      if (w !== inp.w || h !== inp.h || c.filter(v => v >= 0).length !== inp.n) continue;
      const at = (flip: boolean) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!test(c[flip ? w - 1 - x + y * w : x + y * w], inp.cells[x + y * w])) return false; return true; };
      ok = !SYM[i] && at(true) || at(false);
    } else if (e[0] === 'shapeless') {
      const [, ings] = e; [, , res, cnt, comp] = e;
      if (ings.length !== inp.n) continue;
      const items = inp.cells.filter(Boolean); ok = items.length === 1 && ings.length === 1 ? test(ings[0], items[0]) : shapeless(ings, items);
    } else continue;
    if (!ok) continue;
    // CraftingRecipe.getRemainingItems: у каждого предмета сетки — его остаток (ведро, бутылка)
    const rest = grid.map(s => { const r = s && REMAINDER[base(s.id)]; return r ? { id: 'minecraft:' + r, count: 1 } : null; });
    return { result: { id: 'minecraft:' + res!, count: cnt!, ...(comp ? { components: comp } : {}) }, rest };
  }
  return null;
}
