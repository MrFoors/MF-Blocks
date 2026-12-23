// Варочная стойка (BrewingStandBlockEntity): 0…2 — бутылки, 3 — ингредиент, 4 — топливо; сверху — ингредиент, сбоку — бутылки и топливо, снизу забирают бутылки и пустую склянку
import { BREW, REMAINDER } from '../../gen/items.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import { base, put, type Box, type Item, type Part } from './box.ts';

type Own = { fuel: number, totalFuel: number, speed: number, time: number, total: number, ing: string | null, last: string | null };
const INPUT = new Set(BREW.inputs), REAGENT = new Set(BREW.reagents), BOTTLES = [0, 1, 2];
/** рецепты стойки: «вход>ингредиент» → выход (первый по порядку игры) */
const RECIPES = new Map<string, string>(); for (const [a, b, o] of BREW.list) { const k = a + '>' + b; if (!RECIPES.has(k)) RECIPES.set(k, o); }
/** зелье — «предмет|вид» (potion_contents), остальное — предмет */
export function potionKey(it: { id: string, components?: unknown }) {
  const pc = (it.components as Record<string, unknown> | undefined)?.['minecraft:potion_contents'] as string | { potion?: string } | undefined, p = typeof pc === 'string' ? pc : pc?.potion; return base(it.id) + (p ? '|' + base(p) : '');
}
const fromKey = (k: string): Item => { const [id, p] = k.split('|'); return { id: 'minecraft:' + id, count: 1, ...(p ? { components: { 'minecraft:potion_contents': { potion: 'minecraft:' + p } } } : {}) }; };
const result = (it: Item | null, r: Item) => it ? RECIPES.get(potionKey(it) + '>' + base(r.id)) : undefined;
/** isBrewable: ингредиент годится и хоть одна бутылка с рецептом */
const brewable = (r: BlockEntities, p: Part) => { const g = r.read(p, 3); return !!g && REAGENT.has(base(g.id)) && BOTTLES.some(i => result(r.read(p, i), g) !== undefined); };
/** минус один; кончился — остаток, если есть (при оставшихся — выпадает, Э7) */
const spend = (r: BlockEntities, p: Part, slot: number, it: Item) => { const rem = REMAINDER[base(it.id)]; r.write(p, slot, it.count > 1 ? { ...it, count: it.count - 1 } : rem ? { id: 'minecraft:' + rem, count: 1 } : null); };
function brew(r: BlockEntities, p: Part) { const g = r.read(p, 3)!; for (const i of BOTTLES) { const o = result(r.read(p, i), g); if (o) r.write(p, i, fromKey(o)); } spend(r, p, 3, g); }
export const brewingStand: Box = {
  load: (r, p): Own => { // loadAdditional
    const d = (r.env.data(p.k) || {}) as Record<string, unknown>, num = (v: unknown, def: number) => typeof v === 'number' ? v : def, time = num(d.BrewTime, 0), it = time > 0 ? r.read(p, 3) : null;
    return { fuel: num(d.Fuel, 0), totalFuel: num(d.total_fuel, 20), speed: num(d.speed_multiplier, 1), time, total: num(d.total_brew_time, 400), ing: it ? base(it.id) : null, last: null };
  },
  busy: ({ own: b }) => b.time > 0 || b.last === null,
  tick: (r, p, s, { own }) => { // serverTick
    const b = own as Own, fuel = r.read(p, 4), f = fuel && BREW.fuel[base(fuel.id)];
    if (b.fuel <= 0 && f) { b.fuel = b.totalFuel = f[0]; b.speed = f[1]; spend(r, p, 4, fuel); r.notify(p); } // варок и ускорение — из предмета
    const ok = brewable(r, p), g = r.read(p, 3);
    if (b.time > 0) { b.time--; if (b.time === 0 && ok) { brew(r, p); r.env.sound?.(p.x, p.y, p.z, 'block.brewing_stand.brew', 1); } else if (!ok || !g || base(g.id) !== b.ing) b.time = 0; r.notify(p); }
    else if (ok && b.fuel > 0) { b.fuel--; b.time = b.total = Math.ceil(Math.fround(400 / Math.fround(b.speed > 0 ? b.speed : 1))); b.ing = base(g!.id); r.notify(p); }
    const bits = BOTTLES.map(i => !!r.read(p, i)), key = bits.join(); if (key !== b.last) { b.last = key; r.env.quiet(p.x, p.y, p.z, bits.reduce((q, v, i) => put(q, 'has_bottle_' + i, v), s)); } // бутылки на стойке — флагом 2
  },
  slots: (_r, _c, face) => !face ? null : face === 'up' ? [3] : face === 'down' ? [0, 1, 2, 3] : [0, 1, 2, 4],
  canPlace: (r, c, slot, it) => { const id = base(it.id); return slot === 4 ? !!BREW.fuel[id] : slot === 3 ? REAGENT.has(id) : INPUT.has(id) && !r.item(c, slot); },
  canTake: (_r, _c, slot, it) => slot !== 3 || base(it.id) === 'glass_bottle', // снизу из ингредиента — только пустую склянку
};
