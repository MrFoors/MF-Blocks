// Воронки (Э6, шаг 2) — как HopperBlockEntity игры: каждый тик мира (после сущностей, ServerLevel.tickBlockEntities) воронки по очереди
// постановки: перезарядка −1; готова и включена — сначала отдать предмет туда, куда смотрит, потом забрать сверху; что-то сдвинулось —
// перезарядка 8. Воронка, получившая первый предмет, ждёт 8 тиков (7, если уже тикала в этом тике раньше отдающей) — так цепочка
// воронок везёт предмет за 8 тиков на клетку, в каком бы порядке они ни тикали. Каждая смена содержимого — «setChanged» в тех же
// местах, что в игре (у сундука, бочки, раздатчика — и при взятии/класть в пустой слот; у воронки — нет): компараторы рядом узнают.
// Предметы на земле (засасывание сверху), вагонетки с сундуком и воронкой — с сущностями (Э7); печи, стойка, компостер — шаг 5.
import { parse } from './blocks.ts';
import { chestPartner, maxStack, slotsOf, type Container, type Stack } from './containers.ts';

type Part = { x: number, y: number, z: number, k: string, size: number, hopper: boolean };
type Cont = { parts: Part[], size: number, shulker: boolean };
type Item = { id: string, count: number, components?: unknown };
const D: Record<string, [number, number, number]> = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
const K = (x: number, y: number, z: number) => `${x},${y},${z}`;
const same = (a: Item, b: Item) => a.id === b.id && JSON.stringify(a.components ?? null) === JSON.stringify(b.components ?? null); // ItemStack.isSameItemSameComponents
const isShulker = (id: string) => /(^|:|_)shulker_box$/.test(id);

export type HopperEnv = {
  get: (x: number, y: number, z: number) => string | undefined,
  data: (k: string) => Container | undefined,
  /** записать предметы клетки (без истории правок — как тики редстоуна) */
  setData: (k: string, v: Container | null) => void,
  /** BlockEntity.setChanged → Level.updateNeighbourForOutputSignal */
  changed: (x: number, y: number, z: number) => void,
  time: () => number,
  random: () => number,
  /** поставить блок с оповещением соседей (Level.setBlock, флаг 3/11) — вода из ведра раздатчика */
  place: (x: number, y: number, z: number, s: string | null) => void,
  /** костная мука по клетке (BoneMealItem.growCrop): получилось ли */
  bonemeal: (x: number, y: number, z: number) => boolean,
};

export class Hoppers {
  /** воронки в порядке постановки (Level.blockEntityTickers): ключ → [перезарядка, тик мира, когда тикала] */
  private list = new Map<string, { cool: number, ticked: number }>();
  private poked = true; private active = false;
  private env: HopperEnv;
  constructor(env: HopperEnv) { this.env = env; }
  get size() { return this.list.size; }
  has(k: string) { return this.list.has(k); }
  /** что-то в мире или в содержимом поменялось — воронкам есть смысл проверить */
  poke() { this.poked = true; }
  /** есть работа: кто-то перезаряжается, что-то сдвинулось в прошлом тике или мир поменялся */
  get busy() { if (!this.list.size) return false; if (this.poked || this.active) return true; for (const h of this.list.values()) if (h.cool > 0) return true; return false; }
  clear() { this.list.clear(); this.poked = true; this.active = false; }
  /** в клетке поставили или убрали воронку (смена «включена» — та же воронка, место в очереди сохраняется) */
  sync(k: string, s: string | null | undefined) {
    const is = !!s && s.startsWith('minecraft:hopper');
    if (is && !this.list.has(k)) this.list.set(k, { cool: -1, ticked: 0 }); else if (!is) this.list.delete(k);
    this.poked = true;
  }
  /** загрузка мира: в игре порядок — как блок-сущности чанка; у нас — снизу вверх, с севера на юг, с запада на восток */
  load(keys: string[]) {
    this.list.clear(); const p = keys.map(k => k.split(',').map(Number));
    p.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]); for (const [x, y, z] of p) this.list.set(K(x, y, z), { cool: -1, ticked: 0 }); this.poked = true;
  }

  /** HopperBlockEntity.pushItemsTick — все воронки по очереди */
  tick() {
    const t = this.env.time(); this.poked = false; this.active = false;
    for (const [k, h] of [...this.list]) {
      if (!this.list.has(k)) continue; const [x, y, z] = k.split(',').map(Number), s = this.env.get(x, y, z);
      if (!s?.startsWith('minecraft:hopper')) continue;
      h.cool--; h.ticked = t;
      if (h.cool <= 0) { h.cool = 0; if (this.tryMove(x, y, z, k, s, h)) this.active = true; }
    }
  }
  private tryMove(x: number, y: number, z: number, k: string, s: string, h: { cool: number }) {
    const p = parse(s).props; if (h.cool > 0 || p.enabled === 'false') return false;
    const self: Cont = { parts: [{ x, y, z, k, size: 5, hopper: true }], size: 5, shulker: false };
    let changed = false;
    if (!this.isEmpty(self)) changed = this.eject(self, p.facing || 'down');
    if (!this.inventoryFull(self)) changed = this.suck(self) || changed;
    if (changed) { h.cool = 8; this.env.changed(x, y, z); }
    return changed;
  }
  private eject(self: Cont, facing: string) {
    const me = self.parts[0], [a, b, c] = D[facing] || D.down, to = this.containerAt(me.x + a, me.y + b, me.z + c); if (!to) return false;
    if (this.isFull(to)) return false;
    for (let slot = 0; slot < 5; slot++) {
      const st = this.item(self, slot); if (!st) continue;
      const orig = st.count, one = this.removeOne(self, slot);
      if (this.addItem(self, to, one)) { this.setChanged(to); return true; }
      this.restore(self, slot, st, orig);
    }
    return false;
  }
  private suck(self: Cont) {
    const me = self.parts[0], from = this.containerAt(me.x, me.y + 1, me.z); if (!from) return false; // предметы на земле — Э7
    for (let slot = 0; slot < from.size; slot++) {
      const st = this.item(from, slot); if (!st) continue;
      const orig = st.count, one = this.removeOne(from, slot);
      if (this.addItem(from, self, one)) { this.setChanged(from); return true; }
      this.restore(from, slot, st, orig);
    }
    return false;
  }

  // ─── раздатчик и выбрасыватель (DispenserBlock, DropperBlock) ──────────
  /** DispenserBlockEntity.getRandomSlot: случайный непустой слот (каждый следующий непустой — с шансом 1/n) */
  private randomSlot(c: Cont) { let slot = -1, odds = 1; for (let i = 0; i < c.size; i++) if (this.item(c, i) && Math.floor(this.env.random() * odds++) === 0) slot = i; return slot; }
  /** тик сработавшего раздатчика или выбрасывателя (через 4 тика после сигнала) */
  dispense(x: number, y: number, z: number, s: string) {
    const q = parse(s), k = K(x, y, z), self: Cont = { parts: [{ x, y, z, k, size: 9, hopper: false }], size: 9, shulker: false }, me = self.parts[0];
    const slot = this.randomSlot(self); if (slot < 0) return; // пусто — щелчок (звук)
    const st = this.item(self, slot)!, [a, b, c] = D[q.props.facing] || D.north, fx = x + a, fy = y + b, fz = z + c;
    let rest: Item | null;
    if (q.name.replace(/^minecraft:/, '') === 'dropper') { // DropperBlock.dispenseFrom: контейнер перед ним — переложить один; нет — выбросить (предмет на земле — Э7)
      const into = this.containerAt(fx, fy, fz);
      if (!into) rest = { ...st, count: st.count - 1 };
      else rest = this.addItem(self, into, { id: st.id, count: 1, components: st.components }) ? { ...st, count: st.count - 1 } : st;
    } else rest = this.behavior(self, st, fx, fy, fz);
    this.write(me, slot, rest); this.notify(me); // setItem → setChanged
  }
  /** DispenseItemBehavior: вёдра (вылить, набрать), костная мука; остальное — выбросить (на землю — Э7) */
  private behavior(self: Cont, st: Item, x: number, y: number, z: number): Item | null {
    const id = st.id.replace(/^minecraft:/, ''), front = this.env.get(x, y, z), f = front ? parse(front) : null, fn = f?.name.replace(/^minecraft:/, '');
    const drop = (): Item | null => ({ ...st, count: st.count - 1 });
    const consume = (remainder: Item): Item | null => { if (st.count - 1 <= 0) return remainder; this.insert(self, remainder); return { ...st, count: st.count - 1 }; }; // consumeWithRemainder
    if (id === 'water_bucket' || id === 'lava_bucket') { // BucketItem.emptyContents: в воздух, в текучую жидкость; вода — в блок, что берёт воду
      const fluid = id === 'water_bucket' ? 'water' : 'lava', src = `minecraft:${fluid}[level=0]`;
      if (!front || (fn === 'water' || fn === 'lava') && f!.props.level !== '0') { this.env.place(x, y, z, src); return consume({ id: 'minecraft:bucket', count: 1 }); }
      if (fn === fluid && f!.props.level === '0') return consume({ id: 'minecraft:bucket', count: 1 }); // там уже такой источник — вылилось «в него»
      if (fluid === 'water' && f!.props.waterlogged === 'false') { this.env.place(x, y, z, front.replace('waterlogged=false', 'waterlogged=true')); return consume({ id: 'minecraft:bucket', count: 1 }); }
      return drop();
    }
    if (id === 'bucket') { // BucketPickup: источник жидкости — в воздух; блок с водой — без воды
      if ((fn === 'water' || fn === 'lava') && f!.props.level === '0') { this.env.place(x, y, z, null); return consume({ id: 'minecraft:' + fn + '_bucket', count: 1 }); }
      if (f?.props.waterlogged === 'true') { this.env.place(x, y, z, front!.replace('waterlogged=true', 'waterlogged=false')); return consume({ id: 'minecraft:water_bucket', count: 1 }); }
      return drop();
    }
    if (id === 'bone_meal') return this.env.bonemeal(x, y, z) ? { ...st, count: st.count - 1 } : st; // не выросло — мука остаётся
    return drop();
  }
  /** DispenserBlockEntity.insertItem: в пустой или такой же слот; не влезло — выпадает (Э7) */
  private insert(self: Cont, it: Item) {
    let n = it.count; const p = self.parts[0];
    for (let i = 0; i < 9 && n > 0; i++) { const cur = this.item(self, i); if (cur && !same(cur, it)) continue;
      const t = Math.min(n, Math.min(99, maxStack(it.id)) - (cur?.count || 0)); if (t <= 0) continue;
      if (!cur) { this.write(p, i, { ...it, count: t }); this.notify(p); } else this.write(p, i, { ...cur, count: cur.count + t }); n -= t; }
  }

  // ─── контейнеры (Container, CompoundContainer) ────────────────────────
  /** HopperBlockEntity.getContainerAt: блок-сущность-контейнер; двойной сундук — оба (правая половина первой), «заблокирован» — не важно */
  containerAt(x: number, y: number, z: number): Cont | null {
    const s = this.env.get(x, y, z); if (!s) return null; const n = parse(s).name.replace(/^minecraft:/, '');
    if (!/^(chest|trapped_chest|barrel|hopper|dispenser|dropper)$|(^|_)shulker_box$/.test(n)) return null; // печи, стойка, компостер — позже
    const one = (X: number, Y: number, Z: number, st: string): Part => ({ x: X, y: Y, z: Z, k: K(X, Y, Z), size: slotsOf(st), hopper: n === 'hopper' });
    const me = one(x, y, z, s);
    if (n === 'chest' || n === 'trapped_chest') {
      const d = chestPartner(s), q = parse(s).props;
      if (d) { const X = x + d[0], Z = z + d[1], ns = this.env.get(X, y, Z), o = ns && parse(ns);
        if (o && o.name.replace(/^minecraft:/, '') === n && o.props.type !== 'single' && o.props.type !== q.type && o.props.facing === q.facing) {
          const other = one(X, y, Z, ns!), parts = q.type === 'right' ? [me, other] : [other, me]; return { parts, size: 54, shulker: false }; } }
    }
    return { parts: [me], size: me.size, shulker: /shulker_box$/.test(n) };
  }
  private at(c: Cont, slot: number): [Part, number] { const a = c.parts[0]; return slot >= a.size ? [c.parts[1], slot - a.size] : [a, slot]; }
  private item(c: Cont, slot: number): Item | null {
    const [p, s] = this.at(c, slot), st = this.env.data(p.k)?.Items?.find(i => i.Slot === s); return st && st.count > 0 ? st : null;
  }
  private write(p: Part, slot: number, it: Item | null) {
    const d = this.env.data(p.k) || {}, items: Stack[] = (d.Items || []).filter(i => i.Slot !== slot && i.count > 0);
    if (it && it.count > 0) items.push({ Slot: slot, id: it.id, count: it.count, ...(it.components !== undefined ? { components: it.components } : {}) });
    items.sort((a, b) => a.Slot - b.Slot);
    const { Items: _, ...rest } = d; this.env.setData(p.k, items.length || Object.keys(rest).length ? { ...rest, Items: items } : null);
  }
  private notify(p: Part) { this.env.changed(p.x, p.y, p.z); }
  /** setChanged контейнера: у двойного сундука — обе половины */
  private setChanged(c: Cont) { for (const p of c.parts) this.notify(p); }
  private isEmpty(c: Cont) { for (const p of c.parts) if (this.env.data(p.k)?.Items?.some(i => i.count > 0)) return false; return true; }
  /** HopperBlockEntity.isFullContainer: во всех слотах полные стопки */
  private isFull(c: Cont) { for (let s = 0; s < c.size; s++) { const it = this.item(c, s); if (!it || it.count < maxStack(it.id)) return false; } return true; }
  private inventoryFull(c: Cont) { return this.isFull(c); }
  /** removeItem(slot, 1): у сундука и прочих — setChanged, у воронки — нет */
  private removeOne(c: Cont, slot: number): Item {
    const [p, s] = this.at(c, slot), st = this.item(c, slot)!; this.write(p, s, { ...st, count: st.count - 1 }); if (!p.hopper) this.notify(p);
    return { id: st.id, count: 1, components: st.components };
  }
  /** не влезло — вернуть как было (было 1 — это setItem: у сундука — setChanged) */
  private restore(c: Cont, slot: number, st: Item, orig: number) {
    const [p, s] = this.at(c, slot); this.write(p, s, { ...st, count: orig }); if (orig === 1 && !p.hopper) this.notify(p);
  }
  /** HopperBlockEntity.addItem + tryMoveInItem: в первый слот, куда влезает (пустой — положить, такой же — прибавить) */
  private addItem(from: Cont, to: Cont, it: Item) {
    if (to.shulker && isShulker(it.id)) return false; // шалкер в шалкер не кладётся
    for (let slot = 0; slot < to.size; slot++) {
      const [p, s] = this.at(to, slot), cur = this.item(to, slot), wasEmpty = this.isEmpty(to); let ok = false;
      if (!cur) { this.write(p, s, it); if (!p.hopper) this.notify(p); ok = true; }
      else if (same(cur, it) && cur.count < maxStack(cur.id)) { this.write(p, s, { ...cur, count: cur.count + 1 }); ok = true; }
      if (!ok) continue;
      if (wasEmpty && p.hopper) { const h = this.list.get(p.k), f = from.parts[0];
        if (h && h.cool <= 8) { const fh = f.hopper ? this.list.get(f.k) : undefined; h.cool = 8 - (fh && h.ticked >= fh.ticked ? 1 : 0); } }
      this.setChanged(to);
      return true;
    }
    return false;
  }
}
