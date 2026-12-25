// Листва (LeavesBlock): расстояние до бревна по листве — 1…7; 7 и не вечная — опадает от случайного тика (grow.ts)
import { DIR, parse, str } from './blocks.ts';

type Near = (dx: number, dy: number, dz: number) => string | undefined;
const LEAF = /^minecraft:[a-z_]+_leaves\b/, LOG = /^minecraft:([a-z_]+_(log|wood|hyphae)|(stripped_)?(crimson|warped)_stem)\b/;
/** LeavesBlock.getDistanceAt: бревно — 0, листва — своё, остальное — 7 */
export const away = (s: string | null | undefined) => !s ? 7 : LOG.test(s) ? 0 : LEAF.test(s) ? +(parse(s).props.distance ?? 7) : 7;
/** LeavesBlock.updateDistance */
export function distance(nb: Near) { let n = 7; for (const [x, y, z] of Object.values(DIR) as number[][]) n = Math.min(n, away(nb(x, y, z)) + 1); return String(n); }
/** опадает (LeavesBlock.decaying) */
export const decays = (s: string) => LEAF.test(s) && /persistent=false/.test(s) && /distance=7/.test(s);

/** Постройки, где листва ещё «не считалась» (миры до 25.12.2026, чужие штампы): вся — «расстояние 7, не вечная», и разом бы осыпалась.
 *  До которой дотягивается бревно — считаем, остальную поставил игрок — вечная */
export function keepLeaves(cells: Iterable<[number, number, number, string]>, get: (x: number, y: number, z: number) => string | null | undefined, set: (x: number, y: number, z: number, s: string) => void) {
  const old = new Map<string, [number, number, number, string]>(); for (const c of cells) if (decays(c[3])) old.set(c.slice(0, 3).join(), c); if (!old.size) return 0;
  const n = old.size, sides = Object.values(DIR) as number[][], rings: [number, number, number, string][][] = Array.from({ length: 8 }, () => []);
  for (const c of old.values()) { let d = 7; for (const [a, b, e] of sides) d = Math.min(d, away(get(c[0] + a, c[1] + b, c[2] + e)) + 1); if (d < 7) rings[d].push(c); }
  for (let d = 1; d < 7; d++) for (const c of rings[d]) { if (!old.delete(c.slice(0, 3).join())) continue;
    const { name, props } = parse(c[3]); set(c[0], c[1], c[2], str(name, { ...props, distance: String(d) }));
    for (const [a, b, e] of sides) { const q = old.get([c[0] + a, c[1] + b, c[2] + e].join()); if (q) rings[d + 1].push(q); } }
  for (const c of old.values()) set(c[0], c[1], c[2], c[3].replace('persistent=false', 'persistent=true'));
  return n;
}
/** то же для списка блоков (файл .schem, штамп) */
export function keepList<T extends any[]>(list: T[]): T[] {
  const at = new Map<string, T>(); for (const c of list) at.set(c[0] + ',' + c[1] + ',' + c[2], c);
  keepLeaves(list as any, (x, y, z) => at.get(x + ',' + y + ',' + z)?.[3], (x, y, z, s) => { at.get(x + ',' + y + ',' + z)![3] = s; }); return list;
}
