// Мобы в вагонетке: пустая на ходу подбирает того, кого задела (OldMinecartBehavior.pushAndPickupEntities), остальных толкает; седок — один.
// ponytail: лодка на рельсах в вагонетку не садится (в игре — садится), она только мешает проехать
import { box, f32, freePosition, secTouch, type Ent } from '../base.ts';
import type { Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import type { Cart, Minecarts } from '../minecart.ts';
import { LOWER, board, shoves } from './boat.ts';

/** Minecart: canRide — не садятся вовсе */ const NEVER = /^(wither|ender_dragon|warden|iron_golem)$/, LOW = /^(villager|wandering_trader)$/;
/** на сколько седок выше вагонетки */ export const seatY = (type: string, baby: boolean) => (LOW.test(type) ? 0 : f32(.1875)) - f32(LOWER[type] ?? 0) * (baby ? .5 : 1);
export const crew = (w: Mobs, c: Cart) => c.crew?.length ? w.env.list.filter(o => o.kind === 'mob' && !o.removed && (o as Mob).aboard === c.id) as Mob[] : [];
/** кого вагонетка может задеть: живые, не её седок */
export const touches = (w: Mobs, c: Cart) => (w.env.list.filter(o => o.kind === 'mob' && !o.removed && Math.abs(o.x - c.x) < 12 && Math.abs(o.z - c.z) < 12 && Math.abs(o.y - c.y) < 12 && (o as Mob).aboard !== c.id && shoves(w, o))) as Mob[];
export function pick(w: Mobs, c: Cart, q: number[]) {
  for (const p of touches(w, c)) { const b = box(p); if (![0, 1, 2].every(i => b[i] < q[i + 3] && b[i + 3] > q[i])) continue;
    if (!c.rider && !c.crew?.length && p.aboard === undefined && !p.rider && !NEVER.test(p.type) && !w.kind(p).thing) { if (!p.shy) { board(w, c, p); w.brain(p).cart = c; } continue; }
    let x = c.x - p.x, z = c.z - p.z, d = Math.max(Math.abs(x), Math.abs(z)); if (d < f32(.01)) continue; d = Math.sqrt(d); x /= d; z /= d; const k = Math.min(1, 1 / d); x = x * k * f32(.05); z = z * k * f32(.05); // Entity.push: кто везёт — не сдвинется
    if (!p.rider && !p.crew?.length) { p.vx -= x; p.vz -= z; w.changed.add(p); } if (!c.rider && !c.crew?.length) { c.vx += x; c.vz += z; } }
}
/** моб толкает вагонетку в свой тик (AbstractMinecart.push) */
export function shove(c: Cart, p: Mob) {
  if (p.aboard === c.id) return; let x = p.x - c.x, z = p.z - c.z, d = x * x + z * z; if (d < f32(1e-4)) return; d = Math.sqrt(d); x /= d; z /= d; const k = Math.min(1, 1 / d); x = x * k * f32(.1) * .5; z = z * k * f32(.1) * .5; c.vx -= x; c.vz -= z; p.vx += x / 4; p.vz += z / 4;
}
/** тик седока — сразу после вагонетки (rideTick, positionRider) */
export function ride(w: Mobs, c: Cart, each: (e: Mob) => void) {
  const l = crew(w, c); c.crew = l.length ? l.map(o => o.id) : undefined;
  for (const p of l) { w.brain(p).cart = c; p.vx = p.vy = p.vz = 0; each(p); if (p.removed) continue; if (p.aboard === c.id && !c.removed) { p.x = c.x; p.y = c.y + seatY(p.type, p.age < 0); p.z = c.z; secTouch(p); } p.fall = 0; w.sync(p); }
}
/** слез: сбоку от вагонетки; её уже нет — где сидел, если там свободно (dismountVehicle) */
export function alight(w: Mobs, carts: Minecarts, c: Cart, p: Mob) {
  p.aboard = undefined; p.shy = 60; w.brain(p).cart = null; c.crew = c.crew?.filter(i => i !== p.id); if (!c.crew?.length) c.crew = undefined; const W = f32(p.wide! * 2), h = p.tall!; let to: number[];
  if (!c.removed) to = carts.dismountAt(c, [[h, [0, 1, -1]]], Math.min(W, 1) / 2); else { const y = Math.max(p.y, c.y), q = freePosition(w.env.get, w.env.minY, [p.x, y + h / 2, p.z], [W, h], [W, h]); to = q ? [q[0], q[1] - h / 2, q[2]] : [p.x, y, p.z]; }
  [p.x, p.y, p.z] = to; p.path = []; secTouch(p); w.env.noise('entity_dismount', [c.x, c.y, c.z], p); w.changed.add(p);
}
/** активирующий рельс, поломка — высаживает всех */ export const empty = (w: Mobs, carts: Minecarts, c: Cart) => { for (const p of crew(w, c).reverse()) alight(w, carts, c, p); };
