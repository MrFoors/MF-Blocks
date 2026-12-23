// Воронка (HopperBlockEntity): перезарядка −1; готова и включена — сначала отдать предмет туда, куда смотрит, потом забрать сверху; что-то сдвинулось — перезарядка 8.
// Получившая первый предмет ждёт 8 тиков (7, если уже тикала в этом тике раньше отдающей) — так цепочка везёт предмет за 8 тиков на клетку, в каком бы порядке воронки ни тикали.
// Предметы на земле берёт сверху (коробка до 2 блоков над ней, если над ней не целый блок) и когда предмет её касается. Вагонетка с воронкой (MinecartHopper) — контейнер-сущность
// на 5 слотов: каждый тик без перезарядки тянет один предмет из контейнера над собой или с земли
import type { BlockEntities } from '../../blockEntities.ts';
import { parse } from '../../blocks.ts';
import { FLAG, info } from '../../game.ts';
import { HOPPER_OPEN } from '../../gen/items.ts';
import { D, K, OPP, base, type Box, type Cont, type Entry, type Ground, type Part } from './box.ts';

const OPEN = new Set(HOPPER_OPEN);
/** tryMoveItems: сначала отдать, потом взять (pull — что взять: сверху или коснувшийся предмет) */
function move(r: BlockEntities, p: Part, s: string, h: Entry, pull = (self: Cont) => suck(r, self)) {
  const q = parse(s).props; if (h.cool > 0 || q.enabled === 'false') return false; const self: Cont = { parts: [p], size: 5 }; let changed = false;
  if (!r.isEmpty(self)) changed = eject(r, self, q.facing || 'down'); if (!r.isFull(self, null)) changed = pull(self) || changed;
  if (changed) { h.cool = 8; r.env.changed(p.x, p.y, p.z); } return changed;
}
function eject(r: BlockEntities, self: Cont, facing: string) {
  const me = self.parts[0], [a, b, c] = D[facing] || D.down, to = r.containerAt(me.x + a, me.y + b, me.z + c), face = OPP[facing] || 'up'; if (!to || r.isFull(to, face)) return false;
  for (let slot = 0; slot < 5; slot++) { const st = r.item(self, slot); if (!st) continue; const one = r.removeOne(self, slot); if (!r.addStack(self, to, one, face)) { r.setChanged(to); return true; } r.restore(self, slot, st); }
  return false;
}
/** addItem(container, ItemEntity): всё влезло — предмет пропал (true); часть — остаток лежит (false) */
function takeGround(r: BlockEntities, self: Cont, e: Ground) { if (e.removed || e.item.count <= 0) return false; const rest = r.addStack(null, self, { ...e.item }, null); r.env.itemTaken(e, rest); return !rest; }
const grab = (r: BlockEntities, self: Cont, b: number[]) => r.env.itemsIn(b).some(e => takeGround(r, self, e));
function suck(r: BlockEntities, self: Cont) {
  const { x, y, z } = self.parts[0], from = r.containerAt(x, y + 1, z); if (from) return takeFrom(r, from, self);
  const up = r.env.get(x, y + 1, z); if (up && !r.env.moving?.(x, y + 1, z) && ((info(up)?.flags ?? 0) & FLAG.collisionFull) !== 0 && !OPEN.has(base(parse(up).name))) return false; // над воронкой целый блок (и не из тех, что не мешают)
  return grab(r, self, [x, y + 11 / 16, z, x + 1, y + 2, z + 1]);
}
/** взять один предмет снизу контейнера from (tryTakeInItemFromSlot по слотам) */
function takeFrom(r: BlockEntities, from: Cont, self: Cont) {
  for (const slot of r.slots(from, 'down')) {
    const st = r.item(from, slot); if (!st || from.parts[0].box.canTake?.(r, from, slot, st, 'down', self) === false) continue;
    const one = r.removeOne(from, slot); if (!r.addStack(from, self, one, null)) { r.setChanged(from); return true; } r.restore(from, slot, st);
  }
  return false;
}
export const hopper: Box = {
  hush: true, busy: h => h.cool > 0,
  tick: (r, p, s, h) => { h.cool--; h.ticked = r.env.time(); if (h.cool > 0) return; h.cool = 0; return move(r, p, s, h); },
  filled: (r, p, from) => { const h = r.entry(p.k); if (!h || h.cool > 8) return; const f = from?.box === hopper ? r.entry(from.k) : undefined; h.cool = 8 - (f && h.ticked >= f.ticked ? 1 : 0); },
};
/** entityInside: предмет коснулся воронки (в коробке над её дном) — взять его, если воронка готова; eb — коробка предмета */
export function touched(r: BlockEntities, x: number, y: number, z: number, e: Ground, eb: number[]) {
  if (e.removed || e.item.count <= 0 || !(eb[0] < x + 1 && eb[3] > x && eb[1] < y + 2 && eb[4] > y + 11 / 16 && eb[2] < z + 1 && eb[5] > z)) return false;
  const k = K(x, y, z), h = r.entry(k), s = r.env.get(x, y, z); return !!h && !!s && move(r, { x, y, z, k, size: 5, box: hopper, block: 'hopper' }, s, h, self => takeGround(r, self, e));
}
/** MinecartHopper.suckInItems: контейнер над ней (клетка в 1.5 над низом), иначе предметы в коробке воронки над ней, иначе — рядом с ней (своя коробка + 0.25 вбок) */
export function cartSuck(r: BlockEntities, cart: Part, x: number, y: number, z: number) {
  const self: Cont = { parts: [cart], size: 5 }, from = r.containerAt(Math.floor(x), Math.floor(y + 1.5), Math.floor(z), [x, y + 1.5, z]); if (from) return takeFrom(r, from, self);
  return grab(r, self, [x - .5, y + 11 / 16, z - .5, x + .5, y + 2, z + .5]) || grab(r, self, [x - .74, y, z - .74, x + .74, y + .7, z + .74]);
}
