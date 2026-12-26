// Кафедра (LecternBlockEntity.getRedstoneSignal), резная полка, проигрыватель (JukeboxBlock)
import { SONGS } from '../gen/items.ts';
import { parse, str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';
import { P, type Block, type Info } from './block.ts';
import { container } from './container.ts';

type Read = { Page?: number, Book?: { components?: Record<string, { pages?: unknown[] }> } };
/** сколько страниц в книге на кафедре */
export const leaves = (d: Read | undefined) => { const c = d?.Book?.components; return (c?.['minecraft:written_book_content']?.pages ?? c?.['minecraft:writable_book_content']?.pages ?? []).length; };
const lit = (i: Info) => i.p.powered === 'true', flip = (r: Redstone, x: number, y: number, z: number, i: Info, on: boolean) => { r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, powered: String(on) })); r.src = i.n; r.multi(x, y - 1, z); }; // changePowered: сам и блок под ним
/** setPage: перелистнули — страница в границах книги; та же — null. Компараторы узнают раньше сигнала (setChanged, потом signalPageChange) */
export function turnTo(r: Redstone, k: string, d: Read | undefined, to: number, keep: (page: number) => void) {
  const [x, y, z] = P(k), s = r.get(x, y, z), n = leaves(d); if (!s || !d?.Book || !n || parse(s).name !== 'lectern') return false; const p = Math.min(Math.max(Math.trunc(to), 0), n - 1); if (p === (d.Page ?? 0)) return false;
  keep(p); r.forOutput(x, y, z, s); flip(r, x, y, z, r.of(s)!, true); r.schedule(k, 2); return true;
}
export const lectern: Block = {
  side: true, signal: (_r, i) => lit(i) ? 15 : 0, direct: (_r, i, _k, dir) => lit(i) && dir === 'up' ? 15 : 0,
  tick: (r, x, y, z, i) => flip(r, x, y, z, i, false), removed: (r, x, y, z, i) => { if (lit(i)) r.multi(x, y - 1, z); },
  analog: (r, x, y, z, i) => { // доля страниц × 14 + 1
    if (i.p.has_book !== 'true') return 0; const d = r.data(x, y, z) as Read | undefined;
    const pages = leaves(d), page = Math.min(Math.max(d?.Page ?? 0, 0), pages - 1);
    return Math.floor(Math.fround((pages > 1 ? Math.fround(page / Math.fround(pages - 1)) : 1) * 14)) + (d?.Book ? 1 : 0);
  },
};
export const bookshelf: Block = { ...container, analog: (r, x, y, z) => ((r.data(x, y, z) as { last_interacted_slot?: number } | undefined)?.last_interacted_slot ?? -1) + 1 };
export const jukebox: Block = {
  ...container, side: true,
  signal: (r, _i, k) => { const [x, y, z] = P(k); return typeof (r.data(x, y, z) as { ticks_since_song_started?: number } | undefined)?.ticks_since_song_started === 'number' ? 15 : 0; }, // играет — 15 во все стороны (слабый)
  analog: (r, x, y, z) => { const d = (r.data(x, y, z) as { RecordItem?: { id: string } } | undefined)?.RecordItem; return d ? SONGS[d.id.replace(/^minecraft:/, '')]?.[0] ?? 0 : 0; },
};
