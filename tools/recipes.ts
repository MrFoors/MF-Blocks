// Что открывает рецепт (advancement/recipes) и его имя → src/core/player/gen/recipes.ts. Сами рецепты — в core/world/gen/items.ts, здесь — рядом с ними, тем же порядком.
// Запуск: node tools/recipes.ts <папка data/minecraft из ветки 26.3-data репозитория misode/mcmeta>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { COOK_BOOK, CRAFT } from '../src/core/world/gen/items.ts';
const D = process.argv[2].replace(/\/$/, '') + '/', read = (p: string) => JSON.parse(readFileSync(D + p, 'utf8').replaceAll('minecraft:', '')), files = (p: string) => (readdirSync(D + p, { recursive: true }) as string[]).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
const tag = (n: string): string[] => read(`tags/item/${n}.json`).values.flatMap((v: any) => { const s = typeof v === 'string' ? v : v.id; return s[0] === '#' ? tag(s.slice(1)) : [s]; });
const names = (v: string | string[]) => [v].flat().flatMap(s => s[0] === '#' ? tag(s.slice(1)) : [s]);
// у каждого рецепта одно достижение, в нём — любое из условий: есть предмет, вошёл в воду, десять занятых клеток, сразу
const key = new Map<string, string>();
for (const f of files('advancement/recipes')) {
  const j = read(`advancement/recipes/${f}.json`), to: string[] = j.rewards?.recipes ?? []; if (!to.length) continue; if (to.length > 1 || j.requirements?.length !== 1) throw new Error(f); const has = new Set<string>();
  for (const c of Object.values<any>(j.criteria)) { const t = c.trigger, q = c.conditions, it = q?.items?.[0];
    if (t === 'recipe_unlocked' && q.recipes === to[0]) continue; else if (t === 'tick') has.add('*start'); else if (t === 'enter_block' && q.blocks === 'water') has.add('*water'); else if (q?.slots?.occupied?.min === 10) has.add('*ten');
    else if (t === 'inventory_changed' && q.items.length === 1 && Object.keys(it).join() === 'items') names(it.items).forEach(i => has.add(i)); else throw new Error(f + JSON.stringify(c)); }
  key.set(to[0], [...has].sort().join(' '));
}
const KEYS = [...new Set(key.values())].sort(), at = (id: string) => KEYS.indexOf(key.get(id)!);
const all = files('recipe').sort().map(id => ({ id, r: read(`recipe/${id}.json`) })), of = (...t: string[]) => all.filter(a => t.includes(a.r.type));
// порядок игры — по именам: сверяем с уже выгруженными рецептами
const craft = all.filter(a => a.r.type.startsWith('crafting')), list = CRAFT.list as any[][]; if (craft.length !== list.length) throw new Error('верстак: ' + craft.length + ' и ' + list.length);
const row = (id: string, ...more: unknown[]) => [id, at(id), ...more];
const out = {
  crafting_table: craft.map(({ id, r }, i) => { const e = list[i], res = e[0] === 'special' ? e[1] : e[e[0] === 'shaped' ? 4 : 2]; if (res !== (e[0] === 'special' ? id : r.result.id ?? r.result)) throw new Error(`${id}: ${res}`); return key.has(id) ? row(id) : 0; }),
  ...Object.fromEntries([['furnace', 'smelting'], ['blast_furnace', 'blasting'], ['smoker', 'smoking']].map(([k, t]) => [k, of(t).map(({ id, r }, i) => { if (COOK_BOOK[k][i][1] !== (r.result.id ?? r.result)) throw new Error(id); return row(id); })])),
  campfire: of('campfire_cooking').map(({ id, r }) => row(id, r.result.id ?? r.result)),
  stonecutter: of('stonecutting').map(({ id, r }) => row(id, r.result.id ?? r.result, r.ingredient)),
  smithing_table: of('smithing_transform', 'smithing_trim').map(({ id, r }) => r.type === 'smithing_trim' ? row(id, '', r.template) : row(id, r.result.id ?? r.result)),
};
writeFileSync(new URL('../src/core/player/gen/recipes.ts', import.meta.url), `// Сделано tools/recipes.ts из данных игры 26.3 — руками не править
/** что открывает: любой из предметов; *start — сразу, *water — вошёл в воду, *ten — занято десять клеток */
export const KEYS: string[] = ${JSON.stringify(KEYS)};
/** [имя, номер в KEYS, что выходит, из чего]; верстак и печи — по порядку CRAFT.list и COOK_BOOK, 0 — особый рецепт: в книге не бывает */
export const WAYS: Record<string, (0 | [string, number, string?, string?])[]> = ${JSON.stringify(out)};
`);
console.log(KEYS.length, Object.entries(out).map(([k, v]) => k + ' ' + v.filter(Boolean).length).join(', '));
