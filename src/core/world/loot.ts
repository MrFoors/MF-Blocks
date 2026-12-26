// Таблицы добычи блоков (Э7): что выпадает из сломанного блока — как LootTable.getRandomItems в игре. Таблицы — из игры
// (gen/loot.ts, MF-GameDump). Ломают без инструмента (поршень, вода, потеря опоры, взрыв): ни ножниц, ни чар; игрок — своим предметом и его чарами. Случайные числа берутся в том же порядке, что у игры (в сверке со сценой — лентой из записи).
// Порядок: пулы по очереди; условие пула → rolls раз: подходящие записи (у «вариантов» — первая подошедшая), если их больше одной —
// nextInt(сумма весов); предмет проходит функции записи, потом пула, потом таблицы (LootItemFunction.decorate).
import { LOOT } from './gen/loot.ts';
import type { Item } from '../entity/items.ts';

/** случайные числа добычи (RandomSource): nextInt(n), nextFloat() */
export type LootRandom = { int: (n: number) => number, float: () => number };
export type LootCtx = { name: string, props: Record<string, string>, rnd: LootRandom, explosion?: number,
  /** биом сундука (location_check); нет — не известен, ни один не подходит */ biome?: string,
  /** чем ломал игрок (без minecraft:) — ножницы и т.п.; нет — без инструмента */
  tool?: string, /** чары предмета: silk_touch, fortune… */ charms?: Record<string, number>,
  /** функции, которые таблицам блоков не нужны (чары, варево…): сундуки структур */
  more?: (f: any, it: Item) => Item,
  /** блок рядом (location_check: высокая трава смотрит на вторую половину) */
  at: (dx: number, dy: number, dz: number) => string | undefined };

const strip = (s: string) => s.replace(/^minecraft:/, '');
const list = <T>(v: T | T[] | undefined): T[] => v === undefined ? [] : Array.isArray(v) ? v : [v];

/** что выпадет из блока name[props] (пусто — ничего) */
export function blockDrops(c: LootCtx): Item[] {
  const t = LOOT[c.name]; if (!t) return [];
  return roll(t === 1 ? { pools: [{ condition: { type: 'survives_explosion' }, entries: [{ type: 'item', name: c.name }], rolls: 1 }] } : t, c);
}
/** LootTable.getRandomItems: любая таблица (блок, сундук структуры) */
export function roll(table: any, c: LootCtx): Item[] {
  const out: Item[] = [];
  for (const pool of table.pools || []) {
    if (!test(pool.condition, c)) continue;
    const n = num(pool.rolls, c);
    for (let i = 0; i < n; i++) {
      const valid: any[] = []; for (const e of pool.entries) expand(e, c, valid);
      const w = valid.reduce((s, e) => s + (e.weight ?? 1), 0); if (!valid.length || !w) continue;
      let pick = valid[0];
      if (valid.length > 1) { let k = c.rnd.int(w); for (const e of valid) { k -= e.weight ?? 1; if (k < 0) { pick = e; break; } } }
      if (pick.type === 'loot_table') { out.push(...roll(pick.value, c)); continue; } // своя таблица на месте записи. ponytail: функции записи, набора и внешней таблицы к её вещам не применяются — в таблицах построек их там нет
      if (pick.type !== 'item') continue; // dynamic (содержимое горшка, шалкера) — позже, с блок-сущностями
      let it: Item = { id: 'minecraft:' + strip(pick.name), count: 1 };
      for (const f of [...list(pick.modifier), ...list(pool.modifier), ...list(table.modifier)]) it = fn(f, it, c);
      if (it.count > 0) out.push(it);
    }
  }
  return out;
}

/** LootPoolEntryContainer.expand: условие записи; «варианты» — первый подошедший ребёнок, группа — все, «по очереди» — пока подходят */
function expand(e: any, c: LootCtx, out: any[]): boolean {
  if (!test(e.condition, c)) return false;
  const t = strip(e.type);
  if (t === 'alternatives') { for (const ch of e.children || []) if (expand(ch, c, out)) return true; return false; }
  if (t === 'group') { for (const ch of e.children || []) expand(ch, c, out); return true; }
  if (t === 'sequence') { for (const ch of e.children || []) if (!expand(ch, c, out)) return false; return true; }
  if (t === 'empty') { out.push({ ...e, type: 'empty' }); return true; }
  out.push({ ...e, type: t }); return true;
}

/** условия (LootItemCondition.test); строка — именованное условие (tool/can_shear…): без инструмента — нет */
function test(cond: any, c: LootCtx): boolean {
  for (const k of list(cond)) {
    if (typeof k === 'string') return false;
    switch (strip(k.type)) {
      case 'survives_explosion': if (c.explosion !== undefined && !(c.rnd.float() <= Math.fround(1 / c.explosion))) return false; break;
      case 'random_chance': if (!(c.rnd.float() < Math.fround(num(k.chance, c)))) return false; break;
      case 'table_bonus': if (!(c.rnd.float() < Math.fround(k.chances[Math.min(c.charms?.[strip(k.enchantment)] ?? 0, k.chances.length - 1)]))) return false; break;
      case 'match_block': if (!blockIs(k, c.name, c.props)) return false; break;
      case 'location_check': { if (k.predicate?.biomes) { if (!c.biome || !list(k.predicate.biomes).some((b: string) => strip(b) === c.biome)) return false; break; } const s = c.at(k.offsetX ?? 0, k.offsetY ?? 0, k.offsetZ ?? 0), b = k.predicate?.block; if (b && !(s && blockIs(b, ...nameProps(s)))) return false; break; }
      case 'match_tool': { const p = k.predicate ?? {}, ench = p.predicates?.['minecraft:enchantments']; if (!c.tool || !p.items && !ench) return false;
        if (p.items && !list(p.items).some((i: string) => i[0] === '#' ? i.endsWith('cluster_max_harvestables') && /_pickaxe$/.test(c.tool!) : strip(i) === c.tool)) return false;
        if (ench && !ench.every((e: any) => list(e.enchantments).some((n: string) => { const v = c.charms?.[strip(n)] ?? 0; return v >= Math.max(1, e.levels?.min ?? 1) && v <= (e.levels?.max ?? 255); }))) return false; break; }
      case 'entity_properties': if (c.tool === undefined || k.entity !== 'this' || Object.keys(k.predicate ?? {}).length) return false; break; // снег: ломал ли кто-нибудь
      case 'inverted': if (test(k.term, c)) return false; break;
      case 'all_of': if (!k.terms.every((t: any) => test(t, c))) return false; break;
      case 'any_of': if (!k.terms.some((t: any) => test(t, c))) return false; break;
      default: return false; // match_tool, entity_properties… — без инструмента и сущности не выполняются
    }
  }
  return true;
}
const nameProps = (s: string): [string, Record<string, string>] => {
  const m = /^(?:minecraft:)?([^[]+)(?:\[(.*)\])?$/.exec(s)!, p: Record<string, string> = {};
  for (const kv of (m[2] || '').split(',')) if (kv) { const [a, b] = kv.split('='); p[a] = b; }
  return [m[1], p];
};
/** BlockPredicate: блоки (имя или список) и свойства (значение или от и до) */
function blockIs(k: any, name: string, props: Record<string, string>) {
  if (k.blocks && !list(k.blocks).some((b: string) => strip(b) === name)) return false;
  for (const [p, v] of Object.entries(k.state || {})) {
    const have = props[p]; if (have === undefined) return false;
    if (typeof v === 'object') { const x = +have, r = v as any; if (r.min !== undefined && x < +r.min || r.max !== undefined && x > +r.max) return false; }
    else if (String(v) !== have) return false;
  }
  return true;
}

/** числа (NumberProvider): константа, «от и до», биномиальное */
export function num(v: any, c: Pick<LootCtx, 'rnd'>): number {
  if (typeof v === 'number') return v;
  switch (strip(v.type)) {
    case 'constant': return v.value;
    case 'uniform': { const a = num(v.min, c), b = num(v.max, c); return Number.isInteger(a) && Number.isInteger(b) ? (a >= b ? a : c.rnd.int(b - a + 1) + a) : (a >= b ? a : Math.fround(Math.fround(c.rnd.float() * Math.fround(b - a)) + a)); }
    case 'binomial': { const n = num(v.n, c), p = Math.fround(num(v.p, c)); let r = 0; for (let i = 0; i < n; i++) if (c.rnd.float() < p) r++; return r; }
  }
  if (strip(v.type) === 'add') return v.inputs.reduce((s: number, x: any) => s + num(x, c), 0);
  throw new Error('loot: число ' + v.type);
}

/** функции предмета (LootItemFunction); у функции может быть своё условие */
function fn(f: any, it: Item, c: LootCtx): Item {
  if (f.conditions && !test(f.conditions, c) || f.condition && !test(f.condition, c)) return it;
  switch (strip(f.type)) {
    case 'set_count': return { ...it, count: (f.add ? it.count : 0) + num(f.count, c) };
    case 'explosion_decay': { if (c.explosion === undefined) return it; let n = 0; for (let i = 0, p = Math.fround(1 / c.explosion); i < it.count; i++) if (c.rnd.float() <= p) n++; return { ...it, count: n }; }
    case 'limit_count': { const l = f.limit; let n = it.count; if (typeof l === 'number') n = Math.min(n, l); else { if (l.min !== undefined) n = Math.max(n, num(l.min, c)); if (l.max !== undefined) n = Math.min(n, num(l.max, c)); } return { ...it, count: n }; }
    case 'apply_bonus': { // ApplyBonusCount: без инструмента уровень 0, а случайные числа берутся те же
      const fm = strip(f.formula), p = f.parameters || {}, v = c.charms?.[strip(f.enchantment)] ?? 0;
      if (fm === 'uniform_bonus_count') return { ...it, count: it.count + c.rnd.int(p.bonusMultiplier * v + 1) };
      if (fm === 'binomial_with_bonus_count') { let n = it.count; for (let i = 0; i < p.extra + v; i++) if (c.rnd.float() < Math.fround(p.probability)) n++; return { ...it, count: n }; }
      return v > 0 ? { ...it, count: it.count * (Math.max(0, c.rnd.int(v + 2) - 1) + 1) } : it; // ore_drops
    }
    default: return c.more ? c.more(f, it) : it; // copy_components, copy_state… — данные блок-сущности, позже
  }
}
