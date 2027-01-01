// Нажал рукой или предметом на блок без окна: компостер (ComposterBlock), ягодный куст (SweetBerryBushBlock), пещерная лоза (CaveVines.use), котёл (cauldron.ts), еда на костёр (block/entity/campfire.ts).
// Клиент по ответу решает, тратить ли предмет; сам блок меняет ядро (server/core.ts, touch)
import { parse } from './blocks.ts';
import { dip, type Dip } from './cauldron.ts';
import { COMPOST, COOK } from './gen/items.ts';
import { socket } from './endPortal.ts';
import { keyOf, type Vault } from './block/entity/trial.ts';

/** null — нажатие не для блока (предмет делает своё) */
export function touch(s: string | undefined, item: string, /** свойства предмета */ comps?: Record<string, any>, /** над блоком вода */ wet = false, /** данные клетки */ data?: unknown): Dip | null {
  if (!s) return null; const { name: n, props: p } = parse(s); if (n.endsWith('cauldron')) return dip(s, item, comps, wet);
  if (n === 'composter') return +p.level < 8 && COMPOST[item] !== undefined ? { spend: p.level === '7' ? 0 : 1 } : p.level === '8' ? { spend: 0 } : null; // на 7 нажатие съедено, предмет цел
  if (n === 'sweet_berry_bush') return +p.age > 1 && !(item === 'bone_meal' && p.age !== '3') ? { spend: 0 } : null; // костной мукой — подрастить, созревший — собрать
  if (/campfire$/.test(n)) return COOK.campfire?.[item] ? { spend: ((data as { Items?: { count: number }[] } | undefined)?.Items?.filter(i => i.count > 0).length ?? 0) < 4 ? 1 : 0 } : null; // занято — нажатие съедено, еда цела
  if (item === 'ender_eye' && socket(s)) return { spend: 1 }; // око — в рамку портала Края
  if (n === 'vault') { const v = data as Vault | undefined, key = keyOf(v); return item && p.vault_state === 'active' ? { spend: item === key.id && !v?.rewarded ? key.count : 0 } : null; } // VaultBlock.useItemOn: не тот предмет или уже получил — нажатие съедено, предмет цел
  return /^cave_vines(_plant)?$/.test(n) && p.berries === 'true' ? { spend: 0 } : null;
}
