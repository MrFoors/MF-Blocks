// Особые рецепты верстака — у каждого своё правило (DyeRecipe, TransmuteRecipe, FireworkRocketRecipe, FireworkStarRecipe, FireworkStarFadeRecipe,
// BookCloningRecipe, BannerDuplicateRecipe, ShieldDecorationRecipe, DecoratedPotRecipe, ImbueRecipe). Ингредиенты и результаты — из игры (gen/items.ts: CRAFT, DYES);
// починка — player/gear.ts
import { DYES } from './gen/items.ts';
import type { Slot } from './crafting.ts';

/** масштаб карты по номеру (client/charts.ts); null — такой карты нет */
export const atlas: { scale: (id: number) => number | null } = { scale: () => null };
type It = NonNullable<Slot>; type Comp = Record<string, any>;
/** обрезанная сетка: ширина, высота, клетки, сколько предметов; is — подходит ли предмет под ингредиент №i */
type Grid = { w: number, h: number, cells: Slot[], n: number };
export type Made = { result: It, /** клетки обрезанной сетки, где предмет остаётся (книга, флаг) */ keep?: number[] };
const M = 'minecraft:', comps = (s: It) => (s.components ?? {}) as Comp, bare = (id: string) => id.replace(/^minecraft:/, '');
const make = (id: string, count: number, c: Comp): It => ({ id: M + id, count, ...(Object.keys(c).length ? { components: c } : {}) });
const layers = (s: It) => (comps(s)[M + 'banner_patterns'] ?? []) as unknown[];

/** смешать краски с прежним цветом (DyedItemColor.applyDyes): среднее, потом яркость — как средняя яркость красок */
export function mix(old: number | undefined, dyes: number[]) {
  const all = [...(old === undefined ? [] : [old]), ...dyes], n = all.length, rgb = [16, 8, 0].map(b => Math.trunc(all.reduce((s, c) => s + (c >> b & 255), 0) / n));
  const avg = Math.fround(all.reduce((s, c) => s + Math.max(c >> 16 & 255, c >> 8 & 255, c & 255), 0) / n), top = Math.max(...rgb);
  return rgb.reduce((r, v) => r << 8 | (top ? Math.trunc(Math.fround(Math.fround(v * avg) / top)) & 255 : 0), 0);
}
/** предметы сетки по ролям: кто первый подошёл; лишний предмет — null */
function sort<K extends string>(items: It[], roles: [K, (s: It) => boolean][]): Record<K, It[]> | null {
  const o = Object.fromEntries(roles.map(([k]) => [k, []])) as unknown as Record<K, It[]>;
  for (const s of items) { const r = roles.find(([, f]) => f(s)); if (!r) return null; o[r[0]].push(s); } return o;
}
export function special(kind: string, f: Record<string, any>, g: Grid, is: (ing: number, s: It) => boolean): Made | null {
  if (g.n < 2) return null;
  const items = g.cells.filter(Boolean) as It[], ing = (n: string) => (s: It) => is(f[n], s), dye = (s: It) => is(f.dye, s) && !!DYES[bare(s.id)], paint = (l: It[], i: 0 | 1) => l.map(s => DYES[bare(s.id)][i]), [id, count] = f.result as [string, number];
  switch (kind) {
    case 'crafting_dye': { const o = sort(items, [['t', ing('target')], ['d', dye]]); if (o?.t.length !== 1 || !o.d.length) return null; const c = comps(o.t[0]), d = c[M + 'dyed_color'];
      return { result: make(id, count, { ...c, [M + 'dyed_color']: mix(typeof d === 'number' ? d : d?.rgb, paint(o.d, 0)) }) }; }
    case 'crafting_transmute': { const o = sort(items, [['t', ing('input')], ['m', ing('material')]]), [lo, hi] = f.materialCount; if (o?.t.length !== 1 || o.m.length < lo || o.m.length > hi) return null;
      const n = count + (f.addMaterialCountToResult ? o.m.length : 0), to = id || bare(o.t[0].id); return n === 1 && to === bare(o.t[0].id) ? null : { result: make(to, n, comps(o.t[0])) }; }
    case 'crafting_special_firework_rocket': { const o = sort(items, [['p', ing('shell')], ['g', ing('fuel')], ['s', ing('star')]]); if (o?.p.length !== 1 || !o.g.length || o.g.length > 3) return null;
      const ex = o.s.map(s => comps(s)[M + 'firework_explosion']).filter(Boolean); return { result: make(id, count, !ex.length && o.g.length === 1 ? {} /* обычная ракета */ : { [M + 'fireworks']: { ...(ex.length ? { explosions: ex } : {}), flight_duration: o.g.length } }) }; }
    case 'crafting_special_firework_star': { const shape = (s: It) => Object.keys(f.shapes).find(k => is(f.shapes[k], s));
      const o = sort(items, [['w', ing('twinkle')], ['t', ing('trail')], ['g', ing('fuel')], ['d', dye], ['s', s => !!shape(s)]]); if (!o || o.g.length !== 1 || !o.d.length || o.w.length > 1 || o.t.length > 1 || o.s.length > 1) return null;
      return { result: make(id, count, { [M + 'firework_explosion']: { shape: o.s[0] ? shape(o.s[0]) : 'small_ball', colors: paint(o.d, 1), ...(o.t.length ? { has_trail: true } : {}), ...(o.w.length ? { has_twinkle: true } : {}) } }) }; }
    case 'crafting_special_firework_star_fade': { const o = sort(items, [['d', dye], ['t', ing('target')]]); if (o?.t.length !== 1 || !o.d.length) return null; const c = comps(o.t[0]);
      const { shape = 'small_ball', colors, has_trail, has_twinkle } = c[M + 'firework_explosion'] ?? {}; // порядок полей — как у игры: одинаковые звёзды складываются
      return { result: make(id, count, { ...c, [M + 'firework_explosion']: { shape, ...(colors ? { colors } : {}), fade_colors: paint(o.d, 1), ...(has_trail ? { has_trail } : {}), ...(has_twinkle ? { has_twinkle } : {}) } }) }; }
    case 'crafting_special_bookcloning': { const o = sort(items, [['b', ing('source')], ['m', ing('material')]]), b = o?.b[0], w = b && comps(b)[M + 'written_book_content'], gen = w?.generation ?? 0, [lo, hi] = f.allowedGenerations;
      if (o?.b.length !== 1 || !o.m.length || !w || gen < lo || gen > hi) return null; return { result: make(id, count + o.m.length - 1, { ...comps(b!), [M + 'written_book_content']: { ...w, generation: gen + 1 } }), keep: [g.cells.indexOf(b!)] }; }
    case 'crafting_special_bannerduplicate': { if (g.n !== 2 || !items.every(ing('banner')) || items.some(s => layers(s).length > 6)) return null; const src = items.filter(s => layers(s).length);
      return src.length === 1 ? { result: make(id, count, comps(src[0])), keep: [g.cells.indexOf(src[0])] } : null; }
    case 'crafting_special_shielddecoration': { const o = g.n === 2 ? sort(items, [['b', ing('banner')], ['s', ing('target')]]) : null; if (o?.b.length !== 1 || layers(o.s[0]).length) return null;
      const l = layers(o.b[0]), { [M + 'banner_patterns']: _, ...c } = comps(o.s[0]); return { result: make(id, count, { ...c, ...(l.length ? { [M + 'banner_patterns']: l } : {}), [M + 'base_color']: bare(o.b[0].id).replace(/_banner$/, '') }) }; }
    case 'crafting_decorated_pot': { if (g.w !== 3 || g.h !== 3 || g.n !== 4) return null; const at: [string, number][] = [['back', 1], ['left', 3], ['right', 5], ['front', 7]];
      if (!at.every(([k, i]) => g.cells[i] && is(f[k + 'Pattern'], g.cells[i]!))) return null; return { result: make(id, count, { [M + 'pot_decorations']: Object.fromEntries(at.map(([k, i]) => { const { count: __, ...s } = g.cells[i]!; return [k, s]; })) }) }; }
    case 'crafting_special_mapextending': { const c = g.cells[4]; if (g.n !== 9 || !g.cells.every((s, i) => is(i === 4 ? f.map : f.material, s!)) || (atlas.scale(comps(c!)[M + 'map_id']) ?? 4) > 3) return null;
      return { result: make(bare(c!.id), 1, { ...comps(c!), [M + 'map_post_processing']: 'scale' }) }; } // новую картинку даёт client/charts.ts, когда забрали
    case 'crafting_imbue': { if (g.n !== 9 || !g.cells.every((s, i) => is(i === 4 ? f.source : f.material, s!))) return null; const p = comps(g.cells[4]!)[M + 'potion_contents']; return { result: make(id, count, p ? { [M + 'potion_contents']: p } : {}) }; }
  }
  return null;
}
