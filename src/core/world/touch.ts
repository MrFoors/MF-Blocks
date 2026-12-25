// Нажал рукой или предметом на блок без окна: компостер (ComposterBlock), ягодный куст (SweetBerryBushBlock), пещерная лоза (CaveVines.use).
// Клиент по ответу решает, тратить ли предмет; сам блок меняет ядро (server/core.ts, touch)
import { parse } from './blocks.ts';
import { COMPOST } from './gen/items.ts';

/** null — нажатие не для блока (предмет делает своё) */
export function touch(s: string | undefined, item: string): { /** сколько предметов ушло из руки */ spend: number } | null {
  if (!s) return null; const { name: n, props: p } = parse(s);
  if (n === 'composter') return +p.level < 8 && COMPOST[item] !== undefined ? { spend: p.level === '7' ? 0 : 1 } : p.level === '8' ? { spend: 0 } : null; // на 7 нажатие съедено, предмет цел
  if (n === 'sweet_berry_bush') return +p.age > 1 && !(item === 'bone_meal' && p.age !== '3') ? { spend: 0 } : null; // костной мукой — подрастить, созревший — собрать
  return /^cave_vines(_plant)?$/.test(n) && p.berries === 'true' ? { spend: 0 } : null;
}
