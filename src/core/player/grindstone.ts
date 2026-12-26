// Окно точила (GrindstoneMenu): снять чары (кроме проклятий) и починить две одинаковые вещи; за снятые чары — опыт. Без браузера
import { TRADES } from '../world/gen/trades.ts';
import { maxStack } from '../world/containers.ts';
import { damageOf, maxDamage, withDamage } from './gear.ts';
import { Menu, bare, boxMenu, same, type Inv, type It } from './inventory.ts';

const M = 'minecraft:', ENCH = M + 'enchantments', COST = M + 'repair_cost', STORED = M + 'stored_enchantments', CURSES = new Set((TRADES.tags['enchantment/curse'] ?? []).map(e => M + e));
type Levels = Record<string, number>;
const comps = (it: It) => (it.components ?? {}) as Record<string, any>, where = (it: It) => bare(it.id) === 'enchanted_book' ? STORED : ENCH, of = (it: It, k = where(it)): Levels => { const v = comps(it)[k]; return v?.levels ?? v ?? {}; };
const charmed = (it: It) => [ENCH, STORED].some(k => Object.keys(of(it, k)).length > 0), fits = (it: It) => maxDamage(it) > 0 || charmed(it);
const put = (it: It, c: Record<string, any>): It => { const { components: _, ...r } = it; return Object.keys(c).length ? { ...r, components: c } : r; };
/** removeNonCursesFrom: остаются проклятия, цена починки — заново; книга без чар — обычная */
function clean(it: It, l: Levels): It {
  const k = where(it), { [k]: _, [COST]: __, ...c } = comps(it), left = Object.entries(l).filter(([e]) => CURSES.has(e)), cost = 2 ** left.length - 1;
  return put(k === STORED && !left.length ? { ...it, id: M + 'book' } : it, { ...c, ...(left.length ? { [k]: Object.fromEntries(left) } : {}), ...(cost ? { [COST]: cost } : {}) });
}
export function grind(a: It | null, b: It | null): It | null {
  const one = a ?? b; if (!one || (a?.count ?? 0) > 1 || (b?.count ?? 0) > 1) return null; if (!a || !b) return charmed(one) ? clean(one, of(one)) : null;
  if (a.id !== b.id) return null; const m = maxDamage(a); if (!m && (maxStack(a.id) < 2 || !same(a, b))) return null;
  const l = { ...of(a) }; for (const [e, n] of Object.entries(of(b))) if (!CURSES.has(e) || !l[e]) l[e] = Math.max(l[e] ?? 0, n);
  return clean(m ? withDamage({ ...a, count: 1 }, Math.max(m - (2 * m - damageOf(a) - damageOf(b) + Math.trunc(m * 5 / 100)), 0)) : { ...a, count: 2 }, l);
}
/** цена снятых чар (getExperienceFromItem): за вещь — наименьшая цена каждой */
export const worth = (it: It | null) => it ? Object.entries(of(it)).reduce((n, [e, l]) => { const q = TRADES.enchants[bare(e)]; return CURSES.has(e) || !q ? n : n + q.lo[0] + q.lo[1] * (l - 1); }, 0) : 0;
/** сколько опыта: от половины до целой цены */
export const reward = (n: number, rnd = Math.random) => { if (n <= 0) return 0; const h = Math.ceil(n / 2); return h + Math.floor(rnd() * h); };
export class Grindstone {
  input: (It | null)[] = [null, null]; menu: Menu;
  constructor(inv: Inv, drop: (it: It) => void, /** взял результат; xp — опыт за чары */ made: (xp: number) => void) {
    const own = [0, 1].map(i => ({ get: () => this.input[i], set: (v: It | null) => { this.input[i] = v; }, place: fits }));
    const result = { result: true, get: () => this.result, set: () => { }, take: () => { const n = worth(this.input[0]) + worth(this.input[1]); this.input = [null, null]; made(reward(n)); } };
    const { slots } = boxMenu(inv, [...own, result], null, drop); // 0, 1 — вещи, 2 — результат, 3…29 — инвентарь, 30…38 — хотбар
    this.menu = new Menu(inv, slots, i => i === 2 ? [[3, 39, true]] : i < 2 ? [[3, 39]] : this.input[0] && this.input[1] ? [i < 30 ? [30, 39] : [3, 30]] : [[0, 2]], drop); // quickMoveStack
  }
  get result() { return grind(this.input[0], this.input[1]); }
  get wrong() { return (!!this.input[0] || !!this.input[1]) && !this.result; }
  close() { this.menu.close(this.input); }
}
