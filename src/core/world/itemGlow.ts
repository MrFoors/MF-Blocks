// Сколько светит предмет, если его держат, бросили или вставили в рамку, — столько же, сколько его блок (данные игры). В самой игре такого нет:
// вид — как у датапака Dynamic Lights, правила свои. Огонь в воде гаснет, морской огурец светит только в ней
import { BLOCKS, ITEM_BLOCK, defaultState, parse, str, vary, blockOf } from './blocks.ts';
import { emits } from './support.ts';

const FLAME = /torch|fire|candle|lava/, seen = new Map<string, number>(); let of: unknown = null; // запомненное — на одну загрузку данных
const once = (k: string, f: () => number) => { if (of !== BLOCKS) { seen.clear(); of = BLOCKS; } let v = seen.get(k); if (v === undefined) { if (seen.size > 5000) seen.clear(); seen.set(k, v = f()); } return v; };
/** предмет по названию, как в руке: «torch», «light#7» */
export const itemGlow = (item: string | null | undefined, wet: boolean): number => !item ? 0 : once((wet ? '~' : '') + item, () => {
  const n = item.replace(/^minecraft:/, ''), b = blockOf(n); if (!b || wet && FLAME.test(b)) return 0;
  const s = vary(n, defaultState(b)), { props } = parse(s); return emits('waterlogged' in props ? str(b, { ...props, waterlogged: String(wet) }) : s);
});
/** моб: в «окрасе» бывает и то, что он несёт (эндермен — блок, житель и тихоня — предмет): самое яркое из названного */
export const coatGlow = (coat: string, wet: boolean): number => !coat ? 0 : once((wet ? '~' : '') + '@' + coat, () => Math.max(0, ...(coat.match(/minecraft:[a-z_]+/g) ?? []).map(n => itemGlow(n, wet)), ITEM_BLOCK[coat] || BLOCKS[coat] ? itemGlow(coat, wet) : 0));
