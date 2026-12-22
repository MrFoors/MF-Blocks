// Контейнеры с предметами (Э6) — как блок-сущности игры: слоты, стопки, сигнал компаратора.
// Данные клетки (Core.bes) у контейнера — { Items: [{ Slot, id, count, components? }] }, как NBT игры (id — «minecraft:…»).
import { parse } from './blocks.ts';
import { STACK } from './gen/items.ts';

/** предметы внутри шалкера-предмета (компонент container) ↔ предметы контейнера в мире; пусто — null */
export const packItems = (items: Stack[] | undefined) => items?.length ? { 'minecraft:container': [...items].sort((a, b) => a.Slot - b.Slot).map(({ Slot, id, count, components }) => ({ slot: Slot, item: { id, ...(count > 1 ? { count } : {}), ...(components !== undefined ? { components } : {}) } })) } : null;
export const unpackItems = (components: unknown): Stack[] | null => { const l = (components as Record<string, any> | null | undefined)?.['minecraft:container']; return Array.isArray(l) && l.length ? l.filter(e => e?.item?.id).map(e => ({ Slot: e.slot, id: e.item.id, count: e.item.count ?? 1, ...(e.item.components !== undefined ? { components: e.item.components } : {}) })) : null; };
export type Stack = { Slot: number, id: string, count: number, components?: unknown };
export type Container = { Items?: Stack[] };

/** сундуки: обычный, с ловушкой, медные (CopperChestBlock — пара всегда из одинаковых, игра выравнивает окисление) */
export const CHESTS = /^(chest|trapped_chest|(waxed_)?((exposed|weathered|oxidized)_)?copper_chest)$/;
/** сколько слотов у контейнера этого блока; 0 — не контейнер (BlockEntity → Container.getContainerSize) */
export function slotsOf(state: string | null | undefined): number {
  if (!state) return 0; const n = parse(state).name;
  if (CHESTS.test(n) || n === 'barrel' || /(^|_)shulker_box$/.test(n)) return 27;
  if (n === 'hopper') return 5;
  if (n === 'dispenser' || n === 'dropper' || n === 'crafter') return 9;
  if (n === 'furnace' || n === 'blast_furnace' || n === 'smoker') return 3;
  if (n === 'brewing_stand') return 5;
  if (n === 'chiseled_bookshelf') return 6;
  if (n === 'decorated_pot' || n === 'jukebox' || n === 'lectern') return 1;
  if (/_shelf$/.test(n)) return 3; // полки (ShelfBlockEntity)
  return 0;
}
/** сколько в стопке у предмета (max_stack_size по умолчанию, данные игры) */
export const maxStack = (id: string) => STACK[id.replace(/^minecraft:/, '')] ?? 64;
/** Container.getMaxStackSize(stack): min(99, у предмета) */
const maxIn = (id: string) => Math.min(99, maxStack(id));

/** AbstractContainerMenu.getRedstoneSignalFromContainer: доли заполнения слотов, среднее по всем слотам → 0..15 (Mth.lerpDiscrete) */
export function containerSignal(parts: { size: number, items: Stack[] }[]): number {
  let total = 0, size = 0;
  for (const p of parts) { size += p.size; for (const s of p.items) if (s.count > 0) total = Math.fround(total + Math.fround(s.count / maxIn(s.id))); }
  if (!size) return 0;
  total = Math.fround(total / size);
  return Math.floor(Math.fround(total * 14)) + (total > 0 ? 1 : 0);
}
/** сундук в паре: где второй (ChestBlock.getConnectedDirection: левая половина — по часовой от взгляда) */
export function chestPartner(state: string): [number, number] | null {
  const { props: p } = parse(state); if (p.type !== 'left' && p.type !== 'right') return null;
  const cw: Record<string, [number, number]> = { north: [1, 0], east: [0, 1], south: [-1, 0], west: [0, -1] }, d = cw[p.facing]; if (!d) return null;
  return p.type === 'left' ? d : [-d[0], -d[1]];
}
/** «слот:предмет:число;…» — как записыватель сцен (для сверки) */
export function itemsKey(c: Container | null | undefined): string {
  const r = (c as { RecordItem?: Stack } | undefined)?.RecordItem, items = r ? [{ ...r, Slot: 0, count: r.count ?? 1 }] : c?.Items || []; // проигрыватель — пластинка в слоте 0
  const pot = (s: Stack) => { const pc = (s.components as Record<string, unknown> | undefined)?.['minecraft:potion_contents'] as string | { potion?: string } | undefined, p = typeof pc === 'string' ? pc : pc?.potion; return p ? '#' + p.replace(/^minecraft:/, '') : ''; };
  return items.filter(s => s.count > 0).sort((a, b) => a.Slot - b.Slot).map(s => `${s.Slot}:${s.id.replace(/^minecraft:/, '')}${pot(s)}:${s.count}`).join(';');
}
