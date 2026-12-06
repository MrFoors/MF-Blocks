// Цветочный горшок и расписной горшок (глечик) — как в игре (код 26.3: FlowerPotBlock, DecoratedPotBlock).
// Цветочный: ПКМ растением по пустому — посадить (горшок с этим растением), чем угодно другим по занятому — вынуть растение,
// растением по занятому или не растением по пустому — ничего. Расписной: ПКМ предметом — положить один (пустой — любой,
// иначе — такой же, пока не наберётся стопка); пустой рукой или не лезет — только качнётся.
import { BLOCKS, baseOf, parse, str } from './blocks.ts';

// растение → его горшок (Blocks: new FlowerPotBlock(растение, …)); у азалий горшки называются иначе
const POTTED: Record<string, string> = { azalea: 'potted_azalea_bush', flowering_azalea: 'potted_flowering_azalea_bush' };
/** горшок с этим растением (состояние) или null — в горшок не сажается */
export function pottedOf(item: string | null | undefined) {
  const n = baseOf(item || ''); if (!n || n === 'flower_pot' || n === 'air') return null;
  const p = POTTED[n] ?? 'potted_' + n; return BLOCKS[p] ? str(p, {}) : null;
}
/**
 * ПКМ по цветочному горшку предметом item: новое состояние; null — нажатие съедено, ничего не меняется;
 * undefined — это не цветочный горшок
 */
export function flowerPotUse(state: string | null | undefined, item: string | null | undefined): string | null | undefined {
  if (!state) return undefined;
  const n = parse(state).name; if (n !== 'flower_pot' && !/^potted_/.test(n)) return undefined;
  const pot = pottedOf(item);
  if (n === 'flower_pot') return pot ?? null; // FlowerPotBlock.useItemOn → пустой: посадить; не растение — useWithoutItem: пустой — ничего
  return pot ? null : str('flower_pot', {});   // занят: растением — ничего; иначе — вынуть растение
}

/** что лежит в расписном горшке (DecoratedPotBlockEntity.item): предмет (с вариантом, как в хотбаре) и сколько */
export type PotItem = { item: string, count: number };
/** DecoratedPotBlock.useItemOn: положить один; null — не лезет (горшок качнётся «нет») */
export function potInsert(be: PotItem | null | undefined, item: string | null | undefined, max: number): PotItem | null {
  if (!item || baseOf(item) === 'air') return null;
  if (!be || !be.count) return { item, count: 1 };
  return be.item === item && be.count < max ? { item, count: be.count + 1 } : null; // isSameItemSameComponents и стопка не полна
}
