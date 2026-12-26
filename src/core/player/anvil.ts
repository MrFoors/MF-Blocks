// Окно наковальни (AnvilMenu): починка материалом или такой же вещью, объединение чар, имя. Цена — в уровнях. Без браузера
import { ANVIL } from '../world/gen/items.ts';
import { TRADES } from '../world/gen/trades.ts';
import { damageOf, maxDamage, withDamage } from './gear.ts';
import { Menu, bare, boxMenu, type Inv, type It } from './inventory.ts';

const M = 'minecraft:', COST = M + 'repair_cost', NAME = M + 'custom_name', isBook = (it: It) => bare(it.id) === 'enchanted_book', where = (it: It) => M + (isBook(it) ? 'stored_enchantments' : 'enchantments');
const comps = (it: It | null) => (it?.components ?? {}) as Record<string, any>, of = (it: It): Record<string, number> => { const v = comps(it)[where(it)]; return v?.levels ?? v ?? {}; }, spent = (it: It | null): number => comps(it)[COST] ?? 0;
const clash = (a: string, b: string) => !!(TRADES.enchants[a]?.not?.includes(b) || TRADES.enchants[b]?.not?.includes(a)), lies = (e: string, it: It) => !!ANVIL.sets[ANVIL.on[e]]?.includes(bare(it.id));
/** знаков в имени (AnvilMenu.MAX_NAME_LENGTH); с этой цены — «Слишком дорого» */
export const NAME_MAX = 50, TOO = 40;
/** StringUtil.filterText */ export const cleanName = (s: string) => [...s].filter(c => c >= ' ' && c !== '\x7f' && c !== '§').join('');
/** out — что выйдет, cost — уровней, eat — сколько добавки уйдёт (0 — только имя) */
export type Forged = { out: It | null, cost: number, eat: number };
const NONE: Forged = { out: null, cost: 0, eat: 0 };

/** createResult; name — что в поле имени, label — нынешнее название вещи, free — творческий */
export function forge(a: It | null, b: It | null, name: string, label: string, free: boolean): Forged {
  if (!a) return NONE; let out = a, price = 0, eat = b?.count ?? 0; const m = maxDamage(a), ench = { ...of(a) };
  if (b) {
    const book = isBook(b);
    if (m && ANVIL.mend[bare(a.id)]?.includes(bare(b.id))) { // материал: за штуку — четверть прочности
      const step = () => Math.min(damageOf(out), Math.floor(m / 4)); eat = 0; if (step() <= 0) return NONE;
      while (step() > 0 && eat < b.count) { out = withDamage(out, damageOf(out) - step()); price++; eat++; }
    } else {
      if (!book && (a.id !== b.id || !m)) return NONE;
      if (m && !book) { const d = Math.max(0, damageOf(a) + damageOf(b) - m - Math.floor(m * 12 / 100)); if (d < damageOf(a)) { out = withDamage(out, d); price += 2; } }
      let yes = false, no = false;
      for (const [id, l] of Object.entries(of(b))) {
        const e = bare(id), q = TRADES.enchants[e], had = ench[id] ?? 0; if (!q) continue; let ok = free || isBook(a) || lies(e, a);
        for (const o of Object.keys(ench)) if (o !== id && clash(e, bare(o))) { ok = false; price++; }
        if (!ok) { no = true; continue; } yes = true; const lvl = ench[id] = Math.min(q.max, had === l ? l + 1 : Math.max(l, had)), fee = ANVIL.cost[e] ?? 1;
        price += (book ? Math.max(1, Math.floor(fee / 2)) : fee) * lvl; if (a.count > 1) price = TOO;
      }
      if (no && !yes) return NONE;
    }
  }
  const { [COST]: _, [NAME]: was, [where(a)]: __, ...c } = comps(out); let title = was, naming = 0;
  if (name.trim()) { if (name !== label) { naming = 1; title = name; } } else if (was !== undefined) { naming = 1; title = undefined; }
  price += naming; if (price <= 0) return NONE;
  const only = naming === price; let cost = spent(a) + spent(b) + price; if (only) { cost = Math.min(cost, TOO - 1); eat = 0; } if (cost >= TOO && !free) return { out: null, cost, eat: 0 };
  let next = Math.max(spent(a), spent(b)); if (!only) next = next * 2 + 1; // calculateIncreasedRepairCost
  const all = { ...c, ...(title !== undefined ? { [NAME]: title } : {}), ...(next ? { [COST]: next } : {}), ...(Object.keys(ench).length ? { [where(a)]: ench } : {}) }, { components: ___, ...rest } = out;
  return { out: Object.keys(all).length ? { ...rest, components: all } : rest, cost, eat };
}

export class Anvil {
  input: (It | null)[] = [null, null]; name = ''; menu: Menu; private o: { free: () => boolean, level: () => number, label: (it: It) => string };
  constructor(inv: Inv, drop: (it: It) => void, o: { free: () => boolean, /** уровней у игрока */ level: () => number, /** название вещи, как в подсказке */ label: (it: It) => string }, /** взял результат: столько уровней потратить */ made: (cost: number) => void) {
    this.o = o; const own = [0, 1].map(i => ({ get: () => this.input[i], set: (v: It | null) => { this.input[i] = v; } }));
    const result = { result: true, get: () => this.now.out, set: () => { }, locked: () => !this.may, take: () => { const { cost, eat } = this.now, b = this.input[1]; this.input = [null, b && b.count > eat ? { ...b, count: b.count - eat } : null]; made(o.free() ? 0 : cost); } }; // onTake
    const { slots } = boxMenu(inv, [...own, result], null, drop); // 0 — вещь, 1 — добавка, 2 — результат, 3…29 — инвентарь, 30…38 — хотбар
    this.menu = new Menu(inv, slots, i => i === 2 ? [[3, 39, true]] : i < 2 ? [[3, 39]] : [[0, 2]], drop);
  }
  get now() { const [a, b] = this.input; return forge(a, b, this.name, a ? this.o.label(a) : '', this.o.free()); }
  /** mayPickup */
  get may() { const { cost } = this.now; return cost > 0 && (this.o.free() || this.o.level() >= cost); }
  get wrong() { return (!!this.input[0] || !!this.input[1]) && !this.now.out; }
  close() { this.menu.close(this.input); }
}
/** наковальня бьётся от работы: шанс 12 % (AnvilMenu.onTake) */ export const WEAR = .12;
