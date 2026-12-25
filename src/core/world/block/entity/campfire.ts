// Костёр (CampfireBlockEntity): четыре места для еды, у каждого своё время (600 тиков). Горит — готовит, погас — остывает вдвое быстрее; готовое выпадает рядом.
// Не контейнер: воронка его не видит, компаратор тоже. ponytail: сколько уже жарилось, после перезагрузки сайта забывается, как у печи
import { COOK } from '../../gen/items.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import { base, type Box, type Item, type Part } from './box.ts';

type Own = { cook: number[], total: number[] };
export const SEATS = 4, roasts = (id: string) => COOK.campfire?.[base(id)] as [string, number, number] | undefined;
export const isCampfire = (s: string | null | undefined) => !!s && /^minecraft:(soul_)?campfire\[/.test(s);
export const campfire: Box = {
  mute: true, load: (r, p): Own => { const d = r.env.data(p.k) as { CookingTimes?: number[], CookingTotalTimes?: number[] } | undefined; return { cook: Array.from({ length: SEATS }, (_, i) => d?.CookingTimes?.[i] ?? 0), total: Array.from({ length: SEATS }, (_, i) => d?.CookingTotalTimes?.[i] || (it => it ? roasts(it.id)?.[2] ?? 0 : 0)(r.read(p, i))) }; },
  busy: ({ own }) => own.cook.some((n: number) => n > 0),
  tick: (r, p, s, { own: o }: { own: Own }) => {
    if (!/lit=true/.test(s)) { for (let i = 0; i < SEATS; i++) if (o.cook[i] > 0) o.cook[i] = Math.max(0, Math.min(o.total[i], o.cook[i] - 2)); return; }
    let any = false; for (let i = 0; i < SEATS; i++) { const it = r.read(p, i); if (!it) continue; any = true; if (++o.cook[i] < o.total[i]) continue; const c = roasts(it.id); r.env.spill?.(p.x, p.y, p.z, c ? { id: 'minecraft:' + c[0], count: c[1] } : it); r.write(p, i, null); }
    return any;
  },
  data: (r, p) => { const h = r.entry(p.k); if (h) h.own = campfire.load!(r, p); }, // вставка, история
};
/** placeFood: на первое свободное место; false — всё занято или не жарится */
export function place(r: BlockEntities, p: Part, it: Item) {
  const c = roasts(it.id), h = r.entry(p.k); if (!c || !h) return false; for (let i = 0; i < SEATS; i++) if (!r.read(p, i)) { h.own.total[i] = c[2]; h.own.cook[i] = 0; r.write(p, i, { ...it, count: 1 }); return true; } return false;
}
