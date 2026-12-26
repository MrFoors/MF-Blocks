// Книжные полки у стола зачарования (EnchantingTableBlock): кольцо 5×5 в два слоя, между полкой и столом — пусто или то, на место чего ставится блок
import { TABLE } from './gen/items.ts';
type At = (x: number, y: number, z: number) => string | undefined;
const PASS = new Set(TABLE.pass), name = (s: string) => s.replace(/^minecraft:/, '').split('[')[0];
/** BOOKSHELF_OFFSETS */
export const RING: [number, number, number][] = []; for (let x = -2; x <= 2; x++) for (let y = 0; y < 2; y++) for (let z = -2; z <= 2; z++) if (Math.abs(x) === 2 || Math.abs(z) === 2) RING.push([x, y, z]);
/** isValidBookShelf: x, y, z — стол, a, b, c — где полка */
export function powers(at: At, x: number, y: number, z: number, a: number, b: number, c: number) { if (!/^minecraft:bookshelf\b/.test(at(x + a, y + b, z + c) ?? '')) return false; const m = at(x + Math.trunc(a / 2), y + b, z + Math.trunc(c / 2)); return !m || PASS.has(name(m)); }
export const shelves = (at: At, x: number, y: number, z: number) => RING.filter(o => powers(at, x, y, z, ...o)).length;
