// Кафедра (LecternBlockEntity.getRedstoneSignal), резная полка, проигрыватель (JukeboxBlock)
import { SONGS } from '../gen/items.ts';
import { P, type Block } from './block.ts';
import { container } from './container.ts';

export const lectern: Block = {
  analog: (r, x, y, z, i) => { // доля страниц × 14 + 1
    if (i.p.has_book !== 'true') return 0; const d = r.data(x, y, z) as { Page?: number, Book?: { components?: Record<string, { pages?: unknown[] }> } } | undefined, c = d?.Book?.components;
    const pages = (c?.['minecraft:written_book_content']?.pages ?? c?.['minecraft:writable_book_content']?.pages ?? []).length, page = Math.min(Math.max(d?.Page ?? 0, 0), pages - 1);
    return Math.floor(Math.fround((pages > 1 ? Math.fround(page / Math.fround(pages - 1)) : 1) * 14)) + (d?.Book ? 1 : 0);
  },
};
export const bookshelf: Block = { ...container, analog: (r, x, y, z) => ((r.data(x, y, z) as { last_interacted_slot?: number } | undefined)?.last_interacted_slot ?? -1) + 1 };
export const jukebox: Block = {
  ...container, side: true,
  signal: (r, _i, k) => { const [x, y, z] = P(k); return typeof (r.data(x, y, z) as { ticks_since_song_started?: number } | undefined)?.ticks_since_song_started === 'number' ? 15 : 0; }, // играет — 15 во все стороны (слабый)
  analog: (r, x, y, z) => { const d = (r.data(x, y, z) as { RecordItem?: { id: string } } | undefined)?.RecordItem; return d ? SONGS[d.id.replace(/^minecraft:/, '')]?.[0] ?? 0 : 0; },
};
