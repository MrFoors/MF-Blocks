// Какие рецепты игрок знает (ServerRecipeBook; advancement/recipes). Рецепт открывается один раз: нашёл нужный предмет, вошёл в воду, набил десять клеток — или сам по нему что-то сделал.
// Таблица — gen/recipes.ts (tools/recipes.ts). Кто сообщает — client/recipes.ts, книга — client/ui/book.ts. Без браузера
import { COOK_BOOK, CRAFT, SMITH } from '../world/gen/items.ts';
import { KEYS, WAYS } from './gen/recipes.ts';
import { bare, type It } from './inventory.ts';

/** рецепт: имя, где делают, что выходит */
export type Way = { id: string, at: string, out: It };
const it = (id: string, components?: object): It => ({ id: 'minecraft:' + id, count: 1, ...(components ? { components } : {}) });
/** что выходит у верстака: у рецептов с формой и без — как в списке, у особых (покраска, копия карты) — их результат */
const made = (i: number): It => { const e = (CRAFT.list as any[][])[i], s = e[0] === 'special', [res, , comp] = s ? [e[3].result[0] || 'filled_map'] : e.slice(e[0] === 'shaped' ? 4 : 2); return it(res, comp); };
export const ALL = new Map<string, Way>(), byKey = new Map<string, string[]>();
for (const [at, l] of Object.entries(WAYS)) l.forEach((w, i) => {
  if (!w) return; const [id, key, res, from] = w;
  const out = at === 'crafting_table' ? made(i) : COOK_BOOK[at] ? it(COOK_BOOK[at][i][1]) : res ? it(res) : it(SMITH.wear[0], { 'minecraft:trim': { material: 'minecraft:' + Object.values(SMITH.material)[0], pattern: 'minecraft:' + SMITH.pattern[from!] } });
  ALL.set(id, { id, at, out }); for (const k of KEYS[key].split(' ')) { const q = byKey.get(k); if (q) q.push(id); else byKey.set(k, [id]); }
});
/** имя рецепта верстака или печи по номеру в его списке; особый — undefined */
export const idOf = (at: string, i: number) => (WAYS[at]?.[i] || [])[0] as string | undefined;
/** по какому рецепту сделано: печь и костёр — из чего, камнерез — из чего и что, кузнечный стол — что вышло или по какому шаблону отделка */
export function wayOf(at: string, from: string, out = ''): string | undefined {
  if (COOK_BOOK[at]) return idOf(at, COOK_BOOK[at].findIndex(r => r[0].includes(from)));
  return (WAYS[at].find(w => w && (at === 'smithing_table' ? w[2] ? w[2] === out : w[3] === from : w[2] === out && w[3] === from)) || [])[0];
}

export type Saved = { /** старый мир: там книга была открыта вся */ all?: 1, known?: string[], fresh?: string[], /** открылись и отобраны командой: сами больше не откроются */ gone?: string[] };
export class Recipes {
  known: Set<string>; /** ещё не видел в книге */ fresh: Set<string>; gone: Set<string>; /** открылись новые */ opened: (l: Way[]) => void = () => { };
  constructor(d: Saved = {}) { const ok = (l?: string[]) => new Set(l?.filter(id => ALL.has(id))); this.known = d.all ? new Set(ALL.keys()) : ok(d.known); this.fresh = ok(d.fresh); this.gone = ok(d.gone); }
  save(): Saved { return { ...(this.known.size === ALL.size ? { all: 1 } : { known: [...this.known] }), fresh: [...this.fresh], gone: [...this.gone] }; }
  /** addRecipes: открыть; вернёт, сколько новых */
  learn(ids: Iterable<string>) { const l: Way[] = []; for (const id of ids) { const w = ALL.get(id); if (!w || this.known.has(id)) continue; this.known.add(id); this.fresh.add(id); this.gone.delete(id); l.push(w); } if (l.length) this.opened(l); return l.length; }
  /** removeRecipes */
  forget(ids: Iterable<string>) { let n = 0; for (const id of ids) if (this.known.delete(id)) { this.fresh.delete(id); this.gone.add(id); n++; } return n; }
  /** случилось: *start, *water, *ten или предмет в инвентаре. Каждое условие срабатывает один раз */
  hit(keys: Iterable<string>) { const ids = new Set<string>(); for (const k of keys) for (const id of byKey.get(k) ?? []) if (!this.known.has(id) && !this.gone.has(id)) ids.add(id); return this.learn(ids); }
  /** в инвентаре что-то сменилось (InventoryChangeTrigger) */
  bag(items: (It | null)[]) { const l = items.filter(i => i) as It[]; return this.hit([...new Set(l.map(i => bare(i.id))), ...(l.length >= 10 ? ['*ten'] : [])]); }
}
