// Карточка «Новые рецепты!» (RecipeToast): одна на всех — открылись ещё, пока висит, — добавляются в неё; за пять секунд показывает все по очереди
import type { Way } from '../../core/player/recipes.ts';
import { setIcon } from '../../render/icons.ts';
import { nameOf } from '../inv.ts';
import { recipeHooks } from '../recipes.ts';
import { N } from './chat.ts';
import { cards, place } from './feats.ts';

const MS = 5000;
let list: Way[] = [], changed = false, up = false;
async function show() {
  const c = await place('recipe'); c.box.classList.add('rcp'); c.box.innerHTML = `<img alt="" class="at"><img alt=""><span style="top:7px;color:#500050">${N('recipe.toast.title', 'New Recipes Unlocked!')}</span><span style="top:18px;color:#000">${N('recipe.toast.description', 'Check your recipe book')}</span>`;
  const [at, out] = c.box.querySelectorAll('img'); await c.on(); let last = 0, was: Way | null = null; const t0 = performance.now() + 600;
  for (; ;) {
    const t = Math.max(0, performance.now() - t0); if (changed) { last = t; changed = false; } if (t - last >= MS) break;
    const w = list[Math.floor(t / Math.max(1, MS / list.length)) % list.length]; if (w !== was) { was = w; setIcon(at, nameOf({ id: 'minecraft:' + w.at })); setIcon(out, nameOf(w.out)); } await cards.wait(50);
  }
  list = []; up = false; await c.off();
}
recipeHooks.opened = l => { l = l.filter(w => w.id !== 'crafting_table'); if (!l.length) return; list.push(...l); changed = true; if (!up) { up = true; void show(); } }; // верстак — без карточки (show_notification)
