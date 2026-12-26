// Резная полка (ChiseledBookShelfBlockEntity): книги по одной, каждое изменение — блок заново (занятые слоты, последний слот для компаратора). Кафедра (LecternBlockEntity)
import { maxStack, type Container } from '../../containers.ts';
import { BOOKS } from '../../gen/items.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import { base, put, same, type Box, type Item, type Part } from './box.ts';

const BOOK = new Set(BOOKS);
const filled = (r: BlockEntities, p: Part, s: string) => { for (let i = 0; i < 6; i++) s = put(s, `slot_${i}_occupied`, !!r.read(p, i)); return s; };
/** слот поменялся (updateState): последний слот и занятые — setBlockAndUpdate */
function change(r: BlockEntities, p: Part, slot: number, it: Item | null) { r.write(p, slot, it); r.env.setData(p.k, { ...(r.env.data(p.k) || {}), last_interacted_slot: slot } as Container); const s = r.env.get(p.x, p.y, p.z); if (s) r.env.place(p.x, p.y, p.z, filled(r, p, s)); }
export const chiseledBookshelf: Box = {
  whole: true, set: (r, p, slot, it) => { if (it ? BOOK.has(base(it.id)) : r.read(p, slot)) change(r, p, slot, it); }, take: (r, p, slot) => change(r, p, slot, null), // removeItem: весь слот
  canPlace: (r, c, slot, it) => BOOK.has(base(it.id)) && !r.item(c, slot), // книга и не больше одной
  canTake: (r, _c, _slot, it, _face, into) => { if (!into) return true; for (let i = 0; i < into.size; i++) { const t = r.item(into, i); if (!t || same(t, it) && t.count + it.count <= Math.min(99, maxStack(t.id))) return true; } return false; },
  data: (r, p, s) => { const ns = filled(r, p, s); if (ns !== s) r.env.place(p.x, p.y, p.z, ns); },
};
export const lectern: Box = { data: (r, p, s, q) => { const has = !!(r.env.data(p.k) as { Book?: unknown } | undefined)?.Book; if (has !== (q.has_book === 'true')) { r.env.place(p.x, p.y, p.z, put(put(s, 'has_book', has), 'powered', false)); r.env.neighbors(p.x, p.y - 1, p.z); } } }; // книгу положили или забрали (resetBookState): сигнал гаснет, блок под кафедрой узнаёт
