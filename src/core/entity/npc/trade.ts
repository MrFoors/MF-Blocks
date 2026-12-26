// Сделки жителя (VillagerTrade, TradeSet, MerchantOffer, MerchantOffers): какие бывают — gen/trades.ts (из игры), здесь — выбрать, посчитать цену, проверить плату.
// ponytail: карты сокровищ пропускаются (построек-ориентиров в мире нет — в игре без них такой сделки тоже нет); скидки «Герой деревни» нет
import { f32 } from '../base.ts';
import { TRADES } from '../../world/gen/trades.ts';
import { DYES } from '../../world/gen/items.ts';
import { num, type LootRandom } from '../../world/loot.ts';
import { mix } from '../../world/specials.ts';
import { maxStack } from '../../world/containers.ts';
import type { Folk } from './job.ts';

export type Good = { id: string, count: number, components?: unknown };
/** сделка: цена A (без спроса) и B, товар, сколько раз купили и из скольких, опыт жителю, множитель цены, спрос */
export type Deal = { a: Good, b?: Good, out: Good, uses: number, max: number, xp: number, k: number, demand: number, /** скидка (меньше нуля) или наценка за сплетни (specialPriceDiff) */ cut?: number };
/** NEXT_LEVEL_XP_THRESHOLDS */
export const RANKS = [0, 10, 70, 150, 250];
const M = 'minecraft:', PAINTS = Object.values(DYES).map(d => d[0]), clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** «#тег» → список */
const tagged = (v: string | string[], of = 'enchantment') => Array.isArray(v) ? v : v[0] === '#' ? TRADES.tags[of + '/' + v.slice(1)] : [v];

/** EnchantmentHelper.selectEnchantment; able и on — зачаровываемость и на что ложится (у товаров и мобов — свой короткий список) */
export function enchant(r: LootRandom, item: string, cost: number, from: string[], able = item === 'book' ? 1 : TRADES.enchantable[item], on = (id: string) => TRADES.enchants[id].items) {
  const out: [string, number][] = []; if (!able) return out; const q = Math.trunc(able / 4) + 1, E = TRADES.enchants;
  cost += 1 + r.int(q) + r.int(q); const span = f32(f32(f32(r.float() + r.float()) - 1) * f32(.15)); cost = Math.max(1, Math.round(f32(cost + f32(cost * span))));
  let l = from.flatMap((id): [string, number][] => { const e = E[id]; if (item === 'book' || on(id).includes(item)) for (let n = e.max; n >= 1; n--) if (cost >= e.lo[0] + e.lo[1] * (n - 1) && cost <= e.hi[0] + e.hi[1] * (n - 1)) return [[id, n]]; return []; });
  const pick = () => { let k = r.int(l.reduce((s, [id]) => s + E[id].w, 0)); out.push(l.find(([id]) => (k -= E[id].w) < 0)!); };
  if (l.length) { pick(); while (r.int(50) <= cost) { const [p] = out.at(-1)!; l = l.filter(([id]) => id !== p && !E[id].not.includes(p) && !E[p].not.includes(id)); if (!l.length) break; pick(); cost = Math.trunc(cost / 2); } }
  return out;
}
/** функция товара (given_item_modifier); вторым — на сколько дороже (ADDITIONAL_TRADE_COST). null — такой сделки не будет */
function shape(f: any, it: Good, r: LootRandom): [Good, number] | null {
  const id = it.id.replace(M, ''), c = (it.components ?? {}) as Record<string, any>, put = (k: string, v: unknown): Good => ({ ...it, components: { ...c, [M + k]: v } }), n = (v: any) => num(v, { rnd: r });
  switch (f.type) {
    case 'enchant_randomly': { const l = tagged(f.options), e = l[r.int(l.length)], max = TRADES.enchants[e].max, lv = r.int(max) + 1; return [put(id === 'enchanted_book' ? 'stored_enchantments' : 'enchantments', { [M + e]: lv }), f.include_additional_cost_component ? 2 + r.int(5 + lv * 10) + 3 * lv : 0]; }
    case 'enchant_with_levels': { const cost = n(f.levels), l = enchant(r, id, cost, tagged(f.options)); return [l.length ? put('enchantments', Object.fromEntries(l.map(([e, lv]) => [M + e, lv]))) : it, f.include_additional_cost_component && cost > 0 ? cost : 0]; }
    case 'set_random_dyes': { const k = n(f.number_of_dyes); return [k > 0 ? put('dyed_color', mix(undefined, Array.from({ length: k }, () => PAINTS[r.int(PAINTS.length)]))) : it, 0]; }
    case 'set_random_potion': { const l = tagged(f.options, 'potion'); return [put('potion_contents', { potion: M + l[r.int(l.length)] }), 0]; }
    case 'set_stew_effect': { const e = f.effects[r.int(f.effects.length)], t = n(e.duration); return [put('suspicious_stew_effects', [{ id: M + e.type, duration: e.type === 'saturation' ? t : t * 20 }]), 0]; } // мгновенные эффекты — в тиках
    case 'filtered': return Object.keys(c).some(k => /(enchantments|dyed_color|map_id)$/.test(k)) ? [it, 0] : null; // discardItemIfItsNot: чар или краски не вышло
    case 'exploration_map': return [it, 0];
  }
  throw new Error('сделка: ' + f.type);
}
/** VillagerTrade.getOffer; type — одежда жителя */
export function offer(t: any, type: string, r: LootRandom): Deal | null {
  const who = t.merchant_predicate?.predicate; if (who && !variants(who).includes(type)) return null;
  const good = (v: any): Good => ({ id: M + (v.id ?? v), count: v.count ?? 1, ...(v.components ? { components: v.components } : {}) }), price = (v: any, more: number): Good => ({ ...good(v), count: clamp(num(v.count ?? 1, { rnd: r }) + more, 0, maxStack(v.id)) });
  let out = good(t.gives), more = 0; for (const f of [t.given_item_modifier ?? []].flat()) { const s = shape(f, out, r); if (!s) return null; out = s[0]; more += s[1]; }
  const book = (out.components as any)?.[M + 'stored_enchantments']; if (book && t.double_trade_price_enchantments && Object.keys(book).some(e => tagged(t.double_trade_price_enchantments).includes(e.replace(M, '')))) more *= 2;
  const a = price(t.wants, more); if (a.count < 1) return null; const b = t.additional_wants && price(t.additional_wants, 0); if (b && b.count < 1) return null;
  return { a, ...(b ? { b } : {}), out, uses: 0, max: Math.max(num(t.max_uses ?? 4, { rnd: r }), 1), xp: Math.max(num(t.xp ?? 1, { rnd: r }), 0), k: f32(Math.max(num(t.reputation_discount ?? 0, { rnd: r }), 0)), demand: 0 };
}
/** какая одежда подходит (VillagerTypePredicate) */
const variants = (p: any): string[] => { for (const [k, v] of Object.entries(p)) { if (k === M + 'villager/variant') return [v].flat() as string[]; if (v && typeof v === 'object' && !Array.isArray(v)) { const l = variants(v); if (l.length) return l; } } return []; };
/** addOffersFromTradeSet: сделки уровня — наугад, без повторов; не вышла — следующая */
export function stock(v: Folk, r: LootRandom, /** какой набор */ set = v.job + '/' + v.rank): Deal[] {
  const s = TRADES.sets[set], out: Deal[] = []; if (!s) return out; const n = num(s.amount, { rnd: r }), left = [...s.list];
  while (out.length < n && left.length) { const d = offer(TRADES.list[left.splice(r.int(left.length), 1)[0]], v.type, r); if (d) out.push(d); }
  return out;
}
/** getCostA: дороже, пока раскупают (спрос × множитель), и за дурную славу; за добрую — дешевле */
export const cost = (d: Deal) => clamp(d.a.count + Math.max(0, Math.floor(f32(f32(d.a.count * d.demand) * d.k))) + (d.cut ?? 0), 1, maxStack(d.a.id));
export const sold = (d: Deal) => d.uses >= d.max;
type Pay = Good | null;
/** satisfiedBy: x и y — что лежит в двух слотах */
/** ItemCost.test: просят с особыми свойствами (бутылка именно воды) */
const same = (want: Good, it: Good) => !want.components || Object.entries(want.components).every(([k, v]) => JSON.stringify((it.components as any)?.[k]) === JSON.stringify(v));
export const fits = (d: Deal, x: Pay, y: Pay) => !!x && x.id === d.a.id && same(d.a, x) && x.count >= cost(d) && (d.b ? !!y && y.id === d.b.id && y.count >= d.b.count : !y);
/** getRecipeFor: выбрана не первая — только она, иначе — первая подходящая */
export const findDeal = (l: Deal[], x: Pay, y: Pay, hint: number) => hint > 0 && hint < l.length ? fits(l[hint], x, y) ? l[hint] : undefined : l.find(d => fits(d, x, y));
/** updateDemand */
export const demand = (d: Deal) => { d.demand += d.uses - (d.max - d.uses); };
