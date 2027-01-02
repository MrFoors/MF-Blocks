// Открытые рецепты одиночного мира: лежат в записи мира. Правила — core/player/recipes.ts, книга — ui/book.ts, карточка — ui/newRecipes.ts. О предметах и печах сообщает feats.ts
import { idOf, Recipes, wayOf, type Way } from '../core/player/recipes.ts';
import { Menu, type It } from '../core/player/inventory.ts';
import { world } from '../editor/edit.ts';
import { rule } from '../render/gfx.ts';
import { me } from './item/item.ts';
import { SOLO, store } from './state.ts';

const KEY = 'mfb-recipes'; let now = new Recipes(), whose = '';
export const recipeHooks = { /** открылись новые: карточка */ opened: (_: Way[]) => { }, /** книга на экране поменялась */ redraw: () => { } };
const save = () => store.set(KEY, JSON.stringify(now.save()));
/** мир сменился — и книга другая. Записи нет — мир создан раньше, чем рецепты стали открываться: в нём всё известно, как и было */
export function recipes() {
  const id = SOLO?.id ?? ''; if (id === whose) return now; whose = id; let d = {}; try { d = JSON.parse(store.get(KEY) || '{"all":1}'); } catch { /* запись испорчена — сначала */ }
  now = new Recipes(d); now.opened = l => { save(); recipeHooks.opened(l); recipeHooks.redraw(); }; now.hit(['*start']); return now;
}
/** в редакторе известны все */ export const knows = (id: string) => !SOLO || recipes().known.has(id);
/** увидел новые в книге (RecipeBookPage.recipeShown): какие из них новые */
export function seen(ids: string[]) { if (!SOLO) return false; const r = recipes(), l = ids.filter(id => r.fresh.delete(id)); if (l.length) save(); return l.length > 0; }
/** сделал по рецепту сам (awardUsedRecipes) */ export const did = (id: string | undefined) => { if (SOLO && id) recipes().learn([id]); };
export const didAt = (at: string, from: string, out?: string) => did(wayOf(at, from, out));
/** команда /recipe; вернёт, сколько рецептов сменилось */
export function teach(ids: Iterable<string>, give: boolean) { const r = recipes(), n = give ? r.learn(ids) : r.forget(ids); if (n && !give) { save(); recipeHooks.redraw(); } return n; }
export const bagged = (items: (It | null)[]) => recipes().bag(items);
/** EnterBlockTrigger: задел клетку воды */
export function splash() {
  const w = me.w; if (!w) return; const x = w.x + .5, y = w.y + .5, z = w.z + .5;
  for (const dx of [-.299, .299]) for (const dz of [-.299, .299]) for (const dy of [.001, 1]) if (/^minecraft:water\b/.test(world.at(Math.floor(x + dx), Math.floor(y + dy), Math.floor(z + dz)) ?? '')) return void recipes().hit(['*water']);
}
// правило «Крафт только по рецептам»: неизвестный рецепт ничего не даёт; особых оно не касается
Menu.allowed = i => { const id = idOf('crafting_table', i); return !id || !SOLO || !rule('limited_crafting') || knows(id); };
