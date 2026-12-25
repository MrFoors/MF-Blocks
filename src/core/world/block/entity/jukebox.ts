// Проигрыватель (JukeboxBlockEntity, JukeboxSongPlayer): тикает, пока в нём пластинка; играет — сигнал 15 вокруг. own — тиков с начала песни (null — не играет)
import type { Container } from '../../containers.ts';
import { SONGS } from '../../gen/items.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import { base, put, type Box, type Item, type Part } from './box.ts';

type Data = { RecordItem?: Item, ticks_since_song_started?: number } & Record<string, unknown>;
const dataOf = (r: BlockEntities, p: Part) => (r.env.data(p.k) || {}) as Data, save = (r: BlockEntities, p: Part, d: Data) => r.env.setData(p.k, (Object.keys(d).length ? d : null) as Container | null);
/** onSongChanged: соседи узнают (сигнал), компараторы — тоже */
function song(r: BlockEntities, p: Part, t: number | null) { const h = r.entry(p.k); if (h) h.own = t; const { ticks_since_song_started: _, ...d } = dataOf(r, p); save(r, p, t === null ? d : { ...d, ticks_since_song_started: t }); r.env.neighbors(p.x, p.y, p.z); r.notify(p); }
function stop(r: BlockEntities, p: Part) { if ((r.entry(p.k)?.own ?? null) === null && typeof dataOf(r, p).ticks_since_song_started !== 'number') return; r.env.tune?.(p.x, p.y, p.z, false); song(r, p, null); }
/** setTheItem: пластинка — has_record (флаг 2), играть; пусто — стоп */
function set(r: BlockEntities, p: Part, it: Item | null) {
  r.write(p, 0, it); const s = r.env.get(p.x, p.y, p.z); if (s?.startsWith('minecraft:jukebox')) r.env.quiet(p.x, p.y, p.z, put(s, 'has_record', !!it)); if (it && SONGS[base(it.id)]) song(r, p, 0); else stop(r, p);
}
const load = (r: BlockEntities, p: Part) => { const it = r.read(p, 0), t = dataOf(r, p).ticks_since_song_started, q = it && SONGS[base(it.id)]; return q && typeof t === 'number' && t < q[1] + 20 ? t : null; }; // setSongWithoutPlaying: доиграла — не играет
export const jukebox: Box = {
  whole: true, load, busy: h => h.own !== null,
  tick: (r, p, _s, h) => { if (h.own === null) return; const it = r.read(p, 0), q = it && SONGS[base(it.id)]; if (!q || h.own >= q[1] + 20) stop(r, p); else { if (h.own % 20 === 0) r.env.tune?.(p.x, p.y, p.z, true); h.own++; } }, // песня доиграла (длина + 20 тиков) — стоп
  read: (r, p, slot) => { const it = dataOf(r, p).RecordItem; return slot === 0 && it && (it.count ?? 1) > 0 ? { ...it, count: it.count ?? 1 } : null; },
  write: (r, p, _slot, it) => { const { RecordItem: _, ...d } = dataOf(r, p); save(r, p, it && it.count > 0 ? { ...d, RecordItem: { id: it.id, count: it.count, ...(it.components !== undefined ? { components: it.components } : {}) } } : d); },
  set: (r, p, _slot, it) => set(r, p, it), take: (r, p) => set(r, p, null), // splitTheItem: вся пластинка
  canPlace: (r, c, slot, it) => !!SONGS[base(it.id)] && !r.item(c, slot), canTake: (r, _c, _slot, _it, _face, into) => !into || r.anyEmpty(into),
  data: (r, p, _s, q) => { const it = r.read(p, 0); if (!!it !== (q.has_record === 'true')) return set(r, p, it); const h = r.entry(p.k); if (h) h.own = load(r, p); }, // окно: положили или забрали — как рукой; вставка постройки: как сохранено
};
