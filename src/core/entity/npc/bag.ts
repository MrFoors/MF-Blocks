// Мешок жителя (InventoryCarrier): 8 мест под еду, семена и урожай. Подбирает сам — на ходу, а к лежащему ближе 4 блоков подходит.
// При смерти не выпадает, зомби-житель его теряет — как в игре.
import { griefs } from '../mob.ts';
import { f32, type Ent } from '../base.ts';
import type { Item } from '../items.ts';
import type { Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { maxStack, type Stack } from '../../world/containers.ts';
import { same } from '../../world/block/entity/box.ts';
import type { Brain } from '../ai/brain.ts';
import { mindOf, onEnt, once, type Sensor } from '../ai/mind.ts';

export type Bag = Pick<Mob, 'pack'>;
const SLOTS = 8, id = (i: { id: string }) => i.id.replace('minecraft:', ''), itemOf = (i: Ent) => (i as Ent & { item: Item }).item;
/** сытность для жителя (компонент villager_food) */
export const FOOD: Record<string, number> = { bread: 4, potato: 1, carrot: 1, beetroot: 1 };
/** тег villager_picks_up; фермер берёт ещё и костную муку (requestedItems) */
const PICKS = new Set(['wheat_seeds', 'potato', 'carrot', 'beetroot_seeds', 'torchflower_seeds', 'pitcher_pod', 'bread', 'wheat', 'beetroot']);
/** SimpleContainer.canAddItem: свободное место или неполная такая же стопка */
export const room = (e: Bag, it: Item) => { const l = e.pack ?? []; return l.length < SLOTS || l.some(s => same(s, it) && s.count < maxStack(s.id)); };
/** wantsToPickUp */
export const wants = (e: Mob, it: Item) => (PICKS.has(id(it)) || e.vil?.job === 'farmer' && id(it) === 'bone_meal') && room(e, it);
/** SimpleContainer.addItem: сначала в такие же стопки, потом в пустые места; сколько не влезло */
export function put(e: Bag, it: Item): number {
  const l = e.pack ??= [], max = maxStack(it.id); let left = it.count;
  for (const s of l) if (left && same(s, it)) { const n = Math.min(left, max - s.count); if (n > 0) { s.count += n; left -= n; } }
  for (let i = 0; i < SLOTS && left; i++) if (!l.some(s => s.Slot === i)) { const n = Math.min(left, max); l.push({ ...it, Slot: i, count: n }); left -= n; }
  l.sort((a, b) => a.Slot - b.Slot); return left;
}
/** убрать из мешка n штук этой стопки */
export function take(e: Bag, s: Stack, n: number) { if ((s.count -= n) <= 0) e.pack = e.pack!.filter(q => q !== s); }
/** countItem */
export const count = (e: Bag, what: string) => (e.pack ?? []).reduce((n, s) => n + (id(s) === what ? s.count : 0), 0);
/** сытность всего мешка (countFoodPointsInInventory) */
export const points = (e: Bag) => (e.pack ?? []).reduce((n, s) => n + (FOOD[id(s)] ?? 0) * s.count, 0);
/** throwHalfStack: половину большой стопки (больше половины полной) или всё сверх 24 — другому под ноги */
function half(b: Brain, o: Mob, ok: (what: string) => boolean) {
  const { e, env } = b; for (const s of e.pack ?? []) { if (!ok(id(s))) continue; const n = s.count > maxStack(s.id) >> 1 ? s.count >> 1 : s.count - 24; if (n <= 0) continue;
    const { Slot: _, ...it } = s, v = [o.x - e.x, o.y - e.y, o.z - e.z], l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); take(e, s, n); env.toss({ ...it, count: n }, [e.x, e.y + b.eye - f32(.3), e.z], 10, v.map(q => l < f32(1e-5) ? 0 : q / l * f32(.3)) as [number, number, number]); return; }
}
/** TradeWithVillager.tick: лишняя еда — тому, кому мало (фермер отдаёт всем); у фермера — ещё и пшеница, а ему — семена, пшеница и костная мука */
export function share(b: Brain, o: Mob, /** готов отдать фермеру нужное ему: решает в начале разговора */ gives: boolean) {
  const farmer = b.e.vil!.job === 'farmer'; if (points(b.e) >= 24 && (farmer || points(o) < 12)) half(b, o, w => w in FOOD);
  if (farmer && count(b.e, 'wheat') > 32) half(b, o, w => w === 'wheat'); if (gives) half(b, o, w => /^(wheat|wheat_seeds|beetroot_seeds|bone_meal)$/.test(w));
}
/** Mob.aiStep: предметы вплотную — в мешок */
export function pick(w: Mobs, e: Mob) {
  if (e.hp > 0 && griefs(w.env)) for (const i of w.env.loose(e, 1, 0)) { const it = itemOf(i); if (i.removed || !wants(e, it)) continue; const n = it.count - put(e, { ...it }); if (n) w.env.grab(e, i, n < it.count ? n : true); w.changed.add(e); }
}
/** NearestItemSensor: ближний нужный предмет на виду, до 32 блоков */
export const finds = (b: Brain): Sensor => ({ rate: 20, run: () => mindOf(b).set('item', b.env.loose(b.e, 32, 16, true).sort((p, q) => b.far(p) - b.far(q)).find(i => wants(b.e, itemOf(i)) && b.far(i) < 1024 && b.see(i))) });
/** GoToWantedItem: идёт, если никуда не шёл */
export const fetch = (b: Brain, speed: number, near: number) => once(b, ['item', '!walk'], (_t, m) => { const i = m.get('item')!; if (!(b.far(i) < near * near)) return false; m.set('walk', { to: onEnt(b, i, false), speed, near: 0 }); m.set('look', onEnt(b, i)); return true; });
