// Мешок (BundleItem, BundleContents): что внутри и сколько влезет. Предметы — в компоненте bundle_contents, новое — первым.
// Вес — в 64-х долях мешка: предмет весит 64 / размер стопки, мешок в мешке — 4 и всё, что внутри, улей с пчёлами — весь мешок
import { maxStack } from './containers.ts';

type It = { id: string, count: number, components?: unknown };
const KEY = 'minecraft:bundle_contents', comp = (it: It) => (it.components ?? {}) as Record<string, any>;
export const FULL = 64, isBundle = (it: { id: string } | null | undefined) => !!it && /^(minecraft:)?([a-z_]+_)?bundle$/.test(it.id);
export const inBundle = (it: It): It[] => { const l = comp(it)[KEY]; return Array.isArray(l) ? l.map((e: any) => ({ ...e, count: e.count ?? 1 })) : []; };
const unit = (it: It): number => { const bees = comp(it)['minecraft:bees']; return isBundle(it) ? weight(it) + 4 : bees?.length ? FULL : FULL / maxStack(it.id); };
export const weight = (it: It): number => inBundle(it).reduce((a, e) => a + unit(e) * e.count, 0);
/** какой предмет в мешке под мышью выбран колесом (или пальцем); −1 — никакой: достанется первый */
export const chosen = { i: -1 };
/** сколько предметов видно в подсказке (getNumberOfItemsToShow): дюжина, а больше — «+сколько» */
export const shown = (n: number) => Math.min(n, (n > 12 ? 11 : 12) - (n % 4 ? 4 - n % 4 : 0));
const same = (a: It, b: It) => a.id === b.id && JSON.stringify(a.components ?? null) === JSON.stringify(b.components ?? null);
const fill = (b: It, l: It[]): It => { const { [KEY]: _, ...c } = comp(b); if (l.length) c[KEY] = l; const { components: _c, ...r } = b; return Object.keys(c).length ? { ...r, components: c } : r; };
/** положить сколько влезет (Mutable.tryInsert): мешок и сколько вошло; шалкер не лезет (canFitInsideContainerItems) */
export function stow(b: It, it: It): [It, number] {
  const k = /shulker_box$/.test(it.id) ? 0 : Math.max(0, Math.min(it.count, Math.floor((FULL - weight(b)) / unit(it)))); if (!k) return [b, 0];
  const l = inBundle(b), i = maxStack(it.id) > 1 ? l.findIndex(e => same(e, it)) : -1, had = i < 0 ? 0 : l.splice(i, 1)[0].count;
  return [fill(b, [{ ...it, count: had + k }, ...l]), k];
}
/** достать выбранную стопку, без выбора — первую (Mutable.removeOne) */
export function unstow(b: It, i = -1): [It, It | null] { const l = inBundle(b), [got] = l.splice(i >= 0 && i < l.length ? i : 0, 1); return [fill(b, l), got ?? null]; }
