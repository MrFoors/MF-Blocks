// Котёл рукой (CauldronInteractions): ведро, бутылка, помыть кожу, флаг и шалкер. Блок меняет ядро, предмет в руке — клиент (client/ui/… → touch)
import { parse } from './blocks.ts';

type Comps = Record<string, any> | undefined;
export type Dip = { /** что в клетке; нет — не меняется */ to?: string, sound?: string, /** ушло из руки */ spend: number, /** что вместо ушедшего */ give?: { id: string, count: number, components?: Record<string, unknown> }, /** тот же предмет с другими свойствами (кожа без краски) */ wash?: Record<string, unknown> };
const EMPTY = 'minecraft:cauldron', of = (what: string, level?: number) => `minecraft:${what}_cauldron${level ? `[level=${level}]` : ''}`, WATER = { 'minecraft:potion_contents': { potion: 'minecraft:water' } };
const watery = (c: Comps) => { const p = c?.['minecraft:potion_contents']; return String(typeof p === 'string' ? p : p?.potion).replace('minecraft:', '') === 'water'; };
const LEATHER = /^leather_(helmet|chestplate|leggings|boots|horse_armor)$|^wolf_armor$/; // тег cauldron_can_remove_dye
const omit = (c: Record<string, unknown>, k: string) => Object.fromEntries(Object.entries(c).filter(([q]) => q !== k));

/** нажал предметом на котёл; wet — над котлом вода. null — котлу этот предмет не подходит */
export function dip(s: string, item: string, comps: Comps, wet: boolean): Dip | null {
  const { name, props } = parse(s); if (!/^((water|lava|powder_snow)_)?cauldron$/.test(name)) return null; const kind = name.replace(/_?cauldron$/, ''), lv = +(props.level ?? 0), less = lv > 1 ? of(kind, lv - 1) : EMPTY, one = (id: string, components?: Record<string, unknown>) => ({ id: 'minecraft:' + id, count: 1, ...(components ? { components } : {}) });
  const full = /^(water|lava|powder_snow)_bucket$/.exec(item)?.[1]; if (full) return full !== 'water' && wet ? { spend: 0 } : { to: of(full, full === 'lava' ? 0 : 3), sound: 'item.bucket.empty' + (full === 'water' ? '' : '_' + full), spend: 1, give: one('bucket') }; // под водой лава и снег не льются, нажатие съедено
  if (item === 'bucket') return kind === 'lava' || kind && lv === 3 ? { to: EMPTY, sound: 'item.bucket.fill' + (kind === 'water' ? '' : '_' + kind), spend: 1, give: one(kind + '_bucket') } : null;
  if (item === 'potion') return watery(comps) && (!kind || kind === 'water' && lv < 3) ? { to: of('water', lv + 1), sound: 'item.bottle.empty', spend: 1, give: one('glass_bottle') } : null;
  if (kind !== 'water') return null;
  if (item === 'glass_bottle') return { to: less, sound: 'item.bottle.fill', spend: 1, give: one('potion', WATER) };
  if (LEATHER.test(item)) return comps?.['minecraft:dyed_color'] !== undefined ? { to: less, spend: 0, wash: omit(comps, 'minecraft:dyed_color') } : null;
  if (/_banner$/.test(item)) { const l = comps?.['minecraft:banner_patterns']; if (!l?.length) return null; const c = omit(comps!, 'minecraft:banner_patterns'), left = l.slice(0, -1); if (left.length) c['minecraft:banner_patterns'] = left; return { to: less, spend: 1, give: one(item, Object.keys(c).length ? c : undefined) }; } // смывается верхний узор
  return /._shulker_box$/.test(item) ? { to: less, spend: 1, give: one('shulker_box', comps) } : null;
}
/** дождь и снегопад наполняют (CauldronBlock, LayeredCauldronBlock.handlePrecipitation); null — не тот случай */
export function rained(s: string, snow: boolean): string | null {
  const { name, props } = parse(s), k = snow ? 'powder_snow' : 'water'; return name === 'cauldron' ? of(k, 1) : name === k + '_cauldron' && props.level !== '3' ? of(k, +props.level + 1) : null;
}
/** капля с капельника (receiveStalactiteDrip): лава — только в пустой и сразу полный, вода — по уровню */
export function dripped(s: string, fluid: string): string | null { const { name } = parse(s); return fluid === 'lava' ? name === 'cauldron' ? of('lava') : null : /^powder/.test(name) ? null : rained(s, false); }
/** canReceiveStalactiteDrip: котёл, который ждёт такую каплю (и полный — тоже) */
export const waits = (s: string | undefined, fluid: string) => !!s && (/^minecraft:cauldron\b/.test(s) || fluid === 'water' && /^minecraft:water_cauldron\b/.test(s));
