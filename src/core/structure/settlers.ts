// Жильцы постройки (ведьма, житель…): появляются вместе с ней, пропадают с отменой. Стоят в той же записи истории, что и зона.
import type { Mobs } from '../entity/mobs.ts';
import { MOBS } from '../entity/kinds.ts';
import type { Minecarts } from '../entity/minecart.ts';
import type { Mob } from './site.ts';

const born = new WeakMap<Mobs, Map<string, number[]>>();
/** ключ истории зоны и её запись: появилась — заселить, отменили — убрать тех же */
export function settlers(w: Mobs, carts: Minecarts, key: string, v: string | null) {
  let all = born.get(w); if (!all) born.set(w, all = new Map());
  for (const id of all.get(key) ?? []) { const e = w.env.list.find(e => e.id === id && !e.removed); if (e) w.remove(e); }
  all.delete(key); if (!v) return;
  all.set(key, settle(w, carts, JSON.parse(v).mobs ?? []));
}
/** поселить: номера появившихся */
export function settle(w: Mobs, carts: Minecarts, mobs: Mob[]) {
  return mobs.flatMap(m => {
    if (m.frame) { w.env.hang?.(m.frame); return []; } // рамка города Края: не моб. Отменят постройку — упадёт сама, без стены
    if (m.type === 'chest_minecart') { const c = carts.spawn(m.x, m.y, m.z, m.type); if (m.items?.length) c.cont = { Items: m.items }; return [c.id]; }
    const e = w.spawn(m.type, m.x, m.y, m.z, m.yaw); if (!e) return []; e.keep = true; if (m.wild) MOBS[m.type].hatch?.(w, e, Math.floor(m.x), Math.floor(m.y), Math.floor(m.z)); if (m.age) w.setAge(e, m.age); if (m.worn) e.worn = m.worn; if (m.skin) e.skin = m.skin; if (m.vil) e.vil = m.vil; return [e.id]; });
}
