// Рецепты верстака для крафтера (Э6) — как RecipeManager.getRecipeFor(CRAFTING): рецепты из игры (gen/items.ts: CRAFT) по порядку,
// первый подходящий. Сетка 3×3 обрезается до занятых клеток (CraftingInput.ofPositioned); рецепт с формой — та же ширина и высота,
// клетка за клеткой, можно зеркально (если форма не симметрична); без формы — столько же предметов, каждому свой ингредиент
// (StackedContents: подбор с возвратом). Ингредиент проверяет только предмет, не компоненты (Ingredient.test).
// Особые рецепты (покраска, фейерверки, копии книг и флагов…) — specials.ts.
import { CRAFT, REMAINDER } from './gen/items.ts';
import { repair } from '../player/gear.ts';
import { special } from './specials.ts';

export type Slot = { id: string, count: number, components?: unknown } | null;
type Shaped = ['shaped', number, number, number[], string, number, unknown?];
type Shapeless = ['shapeless', number[], string, number, unknown?];
type Entry = Shaped | Shapeless | ['special', string, string, Record<string, any>];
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
  return { w, h, cells, n, /** клетка обрезанной сетки → клетка сетки 3×3 */ at: (c: number) => l + c % w + (t + Math.floor(c / w)) * 3 };
}
function shapeless(ings: number[], items: Slot[]) { // каждому предмету — свой ингредиент
  const used = new Array(ings.length).fill(false);
  const go = (i: number): boolean => { if (i === items.length) return true; for (let j = 0; j < ings.length; j++) if (!used[j] && test(ings[j], items[i])) { used[j] = true; if (go(i + 1)) return true; used[j] = false; } return false; };
  return go(0);
}
/** рецепт №i подходит к обрезанной сетке */
function fits(i: number, inp: NonNullable<ReturnType<typeof input>>) {
  const e = (CRAFT.list as Entry[])[i];
  if (e[0] === 'shaped') {
    const [, w, h, c] = e;
    if (w !== inp.w || h !== inp.h || c.filter(v => v >= 0).length !== inp.n) return false;
    const at = (flip: boolean) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!test(c[flip ? w - 1 - x + y * w : x + y * w], inp.cells[x + y * w])) return false; return true; };
    return !SYM[i] && at(true) || at(false);
  }
  if (e[0] === 'special') return !!special(e[2], e[3], inp, test);
  if (e[1].length !== inp.n) return false;
  const items = inp.cells.filter(Boolean); return items.length === 1 ? test(e[1][0], items[0]) : shapeless(e[1], items);
}
/** в сетке 3×3 лежит именно этот рецепт (Recipe.matches) — для книги рецептов */
export function matchesRecipe(i: number, grid: Slot[]) { prep(); const inp = input(grid); return !!inp && fits(i, inp); }
const left = (s: Slot): Slot => { const r = s && REMAINDER[base(s.id)]; return r ? { id: 'minecraft:' + r, count: 1 } : null; };
/** рецепт для сетки 3×3: результат и что остаётся (ведро от молока…), или null — не крафтится */
export function craft(grid: Slot[]): { result: { id: string, count: number, components?: unknown }, rest: Slot[], /** номер в CRAFT.list */ i: number } | null {
  prep(); const inp = input(grid); if (!inp) return null;
  const list = CRAFT.list as Entry[];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e[0] === 'special') { // у каждого своё правило (specials.ts)
      if (e[2] === 'crafting_special_repairitem') { const two = inp.n === 2 ? inp.cells.filter(Boolean) as NonNullable<Slot>[] : null, r = two && repair(two[0], two[1]); if (r) return { result: r, rest: grid.map(() => null), i }; continue; }
      const m = special(e[2], e[3], inp, test); if (!m) continue;
      const kept = new Set(m.keep?.map(c => inp.at(c))); return { result: m.result, rest: grid.map((s, c) => s && kept.has(c) ? { ...s, count: 1 } : left(s)), i };
    }
    if (!fits(i, inp)) continue;
    const [res, cnt, comp] = (e[0] === 'shaped' ? e.slice(4) : e.slice(2)) as [string, number, unknown?];
    // CraftingRecipe.getRemainingItems: у каждого предмета сетки — его остаток (ведро, бутылка)
    const rest = grid.map(left);
    return { result: { id: 'minecraft:' + res, count: cnt, ...(comp ? { components: comp } : {}) }, rest, i };
  }
  return null;
}
