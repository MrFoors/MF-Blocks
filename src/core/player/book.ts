// Книга рецептов без браузера: список по вкладкам и группам (ClientRecipeBook), что можно сделать из того, что есть (StackedContents),
// и раскладка по сетке (ServerPlaceRecipe, PlaceRecipeHelper). Рецепты, вкладки и группы — из игры (gen/items.ts).
// Какие рецепты уже открыты — player/recipes.ts. Особые (фейерверки, починка, копии флагов и книг) в книге не показываются, как в игре; покраска, копия карты и стрелы с зельем — показываются
import { CRAFT, COOK_BOOK } from '../world/gen/items.ts';
import { maxStack } from '../world/containers.ts';
import { matchesRecipe } from '../world/crafting.ts';
import { bare, same, type Inv, type It } from './inventory.ts';
import { idOf } from './recipes.ts';

export type BookType = 'crafting' | 'furnace' | 'blast_furnace' | 'smoker';
/** ings — ингредиенты (любой из списка), cells — какой ингредиент в какой клетке (−1 — пусто), w × h — форма; без формы w = 0 */
export type Recipe = { i: number, /** имя в игре */ id: string, type: BookType, ings: string[][], cells: number[], w: number, h: number, result: It, cat: string, group: string };
/** вкладки: раздел и значки; первая — «всё» */
export const TABS: Record<BookType, [string, ...string[]][]> = {
  crafting: [['', 'compass'], ['crafting_equipment', 'iron_axe', 'golden_sword'], ['crafting_building_blocks', 'bricks'], ['crafting_misc', 'lava_bucket', 'apple'], ['crafting_redstone', 'redstone']],
  furnace: [['', 'compass'], ['furnace_food', 'porkchop'], ['furnace_blocks', 'stone'], ['furnace_misc', 'lava_bucket', 'emerald']],
  blast_furnace: [['', 'compass'], ['blast_furnace_blocks', 'redstone_ore'], ['blast_furnace_misc', 'iron_shovel', 'golden_leggings']],
  smoker: [['', 'compass'], ['smoker_food', 'porkchop']],
};
/** покраска (DyeRecipe, TransmuteRecipe) — вещь и краска, копия карты — и до восьми пустых, стрелы с зельем (ImbueRecipe) — зелье посередине */
function dyed(e: any[], i: number): Pick<Recipe, 'ings' | 'cells' | 'w' | 'h' | 'result'>[] {
  if (!idOf('crafting_table', i)) return []; const q = e[3], [res, count] = q.result, ing = (n: number) => CRAFT.ing[n], out = (n: number) => ({ id: 'minecraft:' + (res || 'filled_map'), count: n });
  if (e[2] === 'crafting_imbue') return [{ ings: Array.from({ length: 9 }, (_, c) => ing(c === 4 ? q.source : q.material)), cells: [0, 1, 2, 3, 4, 5, 6, 7, 8], w: 3, h: 3, result: out(count) }];
  const [a, b, [min, max]] = e[2] === 'crafting_dye' ? [q.target, q.dye, [1, 1]] : [q.input, q.material, q.materialCount];
  return Array.from({ length: max - min + 1 }, (_, k) => ({ ings: [ing(a), ...Array(min + k).fill(ing(b))], cells: Array.from({ length: min + k + 1 }, (_, c) => c), w: 0, h: 0, result: out(q.addMaterialCountToResult ? count + min + k : count) }));
}
const cache = new Map<BookType, Recipe[][]>();
/** группы рецептов (одна кнопка — одна группа) в порядке игры: по разделам вкладок, внутри — по первому рецепту группы */
export function collections(type: BookType): Recipe[][] {
  let c = cache.get(type); if (c) return c;
  const list: Recipe[] = type === 'crafting'
    ? (CRAFT.list as any[][]).flatMap((e, i): Recipe[] => { const [cat, group] = CRAFT.book[i], id = idOf('crafting_table', i)!; if (e[0] === 'special') return dyed(e, i).map(r => ({ i, id, type, cat, group, ...r })); const sh = e[0] === 'shaped', [res, count, components] = e.slice(sh ? 4 : 2), raw: number[] = sh ? e[3] : e[1];
      const cells: number[] = []; let k = 0; for (const v of raw) cells.push(v < 0 ? -1 : k++);
      return [{ i, id, type, ings: raw.filter(v => v >= 0).map(v => CRAFT.ing[v]), cells, w: sh ? e[1] : 0, h: sh ? e[2] : 0, result: { id: 'minecraft:' + res, count, ...(components ? { components } : {}) }, cat, group }]; })
    : COOK_BOOK[type].map(([ing, res, cat, group], i) => ({ i, id: idOf(type, i)!, type, ings: [ing], cells: [0], w: 1, h: 1, result: { id: 'minecraft:' + res, count: 1 }, cat, group }));
  const by = new Map<string, Recipe[]>(), out: Recipe[][] = [];
  for (const r of list) { const k = r.cat + '|' + r.group, g = r.group ? by.get(k) : undefined; if (g) g.push(r); else { const n = [r]; out.push(n); if (r.group) by.set(k, n); } }
  const ord = TABS[type].map(t => t[0]); c = out.sort((a, b) => ord.indexOf(a[0].cat) - ord.indexOf(b[0].cat)); cache.set(type, c); return c;
}
/** помещается ли в сетку gw × gh (CraftingRecipeBookComponent.canDisplay) */
export const shows = (r: Recipe, gw: number, gh: number) => r.w ? r.w <= gw && r.h <= gh : r.ings.length <= gw * gh;

/** годится в крафт из книги: без повреждений, чар и своего имени (Inventory.isUsableForCrafting) */
const usable = (it: It) => !Object.keys((it.components ?? {}) as object).some(k => /^(minecraft:)?(damage|enchantments|custom_name)$/.test(k));
export type Amounts = Map<string, number>;
/** сколько чего есть: инвентарь (без брони и второй руки) и то, что уже в сетке */
export function amounts(inv: Inv, grid: (It | null)[]): Amounts {
  const m: Amounts = new Map(); for (const it of [...inv.items.slice(0, 36).filter(i => i && usable(i)), ...grid]) if (it) m.set(bare(it.id), (m.get(bare(it.id)) ?? 0) + it.count); return m;
}
/** какой предмет на какой ингредиент, чтобы хватило на n штук (подбор с перестановками, как RecipePicker); null — не хватает */
export function pick(r: Recipe, have: Amounts, n: number): string[] | null {
  const got: string[] = [], users = new Map<string, number[]>(), cap = (id: string) => Math.floor((have.get(id) ?? 0) / n);
  const seat = (i: number, seen: Set<string>): boolean => { for (const id of r.ings[i]) { const c = cap(id); if (!c || seen.has(id)) continue; seen.add(id); const u = users.get(id) ?? []; users.set(id, u);
    if (u.length < c) { u.push(i); got[i] = id; return true; }
    for (let k = 0; k < u.length; k++) if (seat(u[k], seen)) { u[k] = i; got[i] = id; return true; } } return false; };
  for (let i = 0; i < r.ings.length; i++) if (!seat(i, new Set())) return null;
  return got;
}
export const canCraft = (r: Recipe, have: Amounts) => !!pick(r, have, 1);
/** на сколько раз хватит (tryPickAll) */
export function biggest(r: Recipe, have: Amounts) { let lo = 0, hi = Math.min(...r.ings.map(l => l.reduce((s, id) => s + (have.get(id) ?? 0), 0))); while (lo < hi) { const m = (lo + hi + 1) >> 1; if (pick(r, have, m)) lo = m; else hi = m - 1; } return lo; }
/** клетки сетки gw × gh для рецепта: [клетка, ингредиент]. Форма уже половины сетки — посередине (PlaceRecipeHelper) */
export function spread(r: Recipe, gw: number, gh: number): [number, number][] {
  if (!r.w) return r.ings.map((_, i) => [i, i]);
  const off = (g: number, k: number) => k < g / 2 ? Math.floor(g / 2 - k / 2) : 0, x0 = off(gw, r.w), y0 = off(gh, r.h);
  return r.cells.flatMap((c, i): [number, number][] => c < 0 ? [] : [[(y0 + Math.floor(i / r.w)) * gw + x0 + i % r.w, c]]);
}

type Cell = { get(): It | null, set(v: It | null): void };
export type Place = { inv: Inv, gw: number, gh: number, /** клетки сетки */ grid: Cell[], /** что освободить перед раскладкой (у печи — ещё и результат) */ clear: Cell[], /** что уже лежит в окне и считается */ extra: Cell[], creative: boolean, drop: (it: It) => void };
const room = (inv: Inv, it: It) => inv.items.some((c, i) => !!c && (i < 36 || i === 40) && same(c, it) && c.count < maxStack(it.id));
/** старое из сетки влезет обратно в инвентарь (testClearGrid) */
function clearable(p: Place) {
  const free = p.inv.items.slice(0, 36).filter(i => !i).length, list: It[] = [];
  for (const c of p.grid) { const it = c.get(); if (!it || room(p.inv, it)) continue;
    const j = list.findIndex(l => l.id === it.id && l.count + it.count <= maxStack(l.id)); if (j >= 0) { list[j] = { ...list[j], count: list[j].count + it.count }; continue; }
    if (list.length >= free) return false; list.push(it); }
  return true;
}
/** в сетке уже лежит этот рецепт */
function placed(p: Place, r: Recipe) {
  if (r.type !== 'crafting') { const it = p.grid[0].get(); return !!it && r.ings[0].includes(bare(it.id)); }
  const g: (It | null)[] = Array(9).fill(null); p.grid.forEach((c, i) => g[i % p.gw + Math.floor(i / p.gw) * 3] = c.get()); return matchesRecipe(r.i, g);
}
/** тап по рецепту: разложить по сетке из инвентаря; лежит он же — добавить ещё по одному; all (Shift) — сколько хватит.
 *  «ghost» — не хватает: сетка освобождена, показать подсказку; null — ничего не сделано */
export function place(p: Place, r: Recipe, all: boolean): 'ok' | 'ghost' | null {
  if (!p.creative && !clearable(p)) return null;
  const have = amounts(p.inv, p.extra.map(c => c.get()));
  const clear = () => { for (const c of p.clear) { const it = c.get(); c.set(null); if (it) { const l = p.inv.add(it); if (l) p.drop(l); } } };
  if (!canCraft(r, have)) { clear(); return 'ghost'; }
  const big = biggest(r, have), was = placed(p, r), now = p.grid.map(c => c.get()).filter(i => !!i);
  if (was && now.some(it => Math.min(big, maxStack(it.id)) < it.count + 1)) return 'ok';
  let n = all ? big : was ? Math.min(...now.map(i => i.count)) + 1 : 1, use = pick(r, have, n); if (!use) return 'ok';
  const m = Math.min(n, ...use.map(maxStack)); if (m !== n) { n = m; use = pick(r, have, n); if (!use) return 'ok'; }
  clear();
  for (const [cell, ing] of spread(r, p.gw, p.gh)) { const c = p.grid[cell]; let left = n;
    while (left > 0) { const at = c.get(), j = p.inv.items.findIndex((it, i) => !!it && i < 36 && bare(it.id) === use[ing] && usable(it) && (!at || same(at, it))); if (j < 0) break;
      const it = p.inv.items[j]!, q = Math.min(left, it.count); p.inv.shrink(j, q); c.set({ ...it, count: (at?.count ?? 0) + q }); left -= q; } }
  return 'ok';
}
