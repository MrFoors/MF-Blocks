// Блок-сущности, что тикают (Э6): воронки и печи — как в игре, каждый тик мира (после сущностей, ServerLevel.tickBlockEntities)
// по очереди постановки. Тут же — раздатчик и выбрасыватель (их тик — от редстоуна) и общие правила контейнеров.
//
// Воронка (HopperBlockEntity): перезарядка −1; готова и включена — сначала отдать предмет туда, куда смотрит, потом забрать сверху;
// что-то сдвинулось — перезарядка 8. Воронка, получившая первый предмет, ждёт 8 тиков (7, если уже тикала в этом тике раньше
// отдающей) — так цепочка везёт предмет за 8 тиков на клетку, в каком бы порядке воронки ни тикали.
// Печь, плавильная печь, коптильня (AbstractFurnaceBlockEntity): слоты — сырьё, топливо, результат; сверху воронка кладёт в сырьё,
// сбоку — в топливо, снизу забирает результат (и пустое ведро из топлива). Рецепты и топливо — из игры (gen/items.ts: COOK, FUEL).
// Каждая смена содержимого — «setChanged» в тех же местах, что в игре: компараторы рядом узнают.
// Предметы на земле, вагонетки с сундуком и воронкой — с сущностями (Э7); варочная стойка, компостер, автокрафтер — дальше в шаге 5.
import { parse } from './blocks.ts';
import { chestPartner, maxStack, slotsOf, type Container, type Stack } from './containers.ts';
import { BOTTOM_TAKE, COOK, FUEL, REMAINDER } from './gen/items.ts';
import { craft, type Slot } from './crafting.ts';

/** как ведёт себя контейнер при записи (setItem): сундук и прочие — setChanged; воронка — нет; печь — своё (сырьё сменилось — заново) */
type Kind = 'base' | 'hopper' | 'furnace' | 'crafter';
type Part = { x: number, y: number, z: number, k: string, size: number, kind: Kind, block: string };
type Cont = { parts: Part[], size: number, shulker: boolean, furnace: boolean };
type Item = { id: string, count: number, components?: unknown };
type Furnace = { lit: number, litTotal: number, cook: number, cookTotal: number, speed: number };
type Entry = { cool: number, ticked: number, f?: Furnace, craft?: number };
const D: Record<string, [number, number, number]> = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
const OPP: Record<string, string> = { down: 'up', up: 'down', north: 'south', south: 'north', west: 'east', east: 'west' };
const K = (x: number, y: number, z: number) => `${x},${y},${z}`;
const base = (id: string) => id.replace(/^minecraft:/, '');
const same = (a: Item, b: Item) => a.id === b.id && JSON.stringify(a.components ?? null) === JSON.stringify(b.components ?? null); // ItemStack.isSameItemSameComponents
const isShulker = (id: string) => /(^|:|_)shulker_box$/.test(id);
const FURNACES = /^(furnace|blast_furnace|smoker)$/;
const TICKING = /^minecraft:(hopper|furnace|blast_furnace|smoker|crafter)\b/;
const BOTTOM = new Set(BOTTOM_TAKE);

export type HopperEnv = {
  get: (x: number, y: number, z: number) => string | undefined,
  data: (k: string) => Container | undefined,
  /** записать предметы клетки (без истории правок — как тики редстоуна) */
  setData: (k: string, v: Container | null) => void,
  /** BlockEntity.setChanged → Level.updateNeighbourForOutputSignal */
  changed: (x: number, y: number, z: number) => void,
  time: () => number,
  random: () => number,
  /** поставить блок с оповещением соседей (Level.setBlock, флаг 3/11): вода из ведра раздатчика, печь зажглась */
  place: (x: number, y: number, z: number, s: string | null) => void,
  /** поставить блок флагом 2: соседи не узнают, формы — да (наблюдатель видит) */
  quiet: (x: number, y: number, z: number, s: string) => void,
  /** костная мука по клетке (BoneMealItem.growCrop): получилось ли */
  bonemeal: (x: number, y: number, z: number) => boolean,
};

export class Hoppers {
  /** воронки и печи в порядке постановки (Level.blockEntityTickers) */
  private list = new Map<string, Entry>();
  private poked = true; private active = false;
  private env: HopperEnv;
  constructor(env: HopperEnv) { this.env = env; }
  get size() { return this.list.size; }
  has(k: string) { return this.list.has(k); }
  /** что-то в мире или в содержимом поменялось — есть смысл проверить */
  poke() { this.poked = true; }
  /** есть работа: воронка перезаряжается, печь горит или остывает, что-то сдвинулось в прошлом тике или мир поменялся */
  get busy() {
    if (!this.list.size) return false; if (this.poked || this.active) return true;
    for (const h of this.list.values()) if (h.cool > 0 || h.f && (h.f.lit > 0 || h.f.cook > 0) || h.craft! > 0) return true; return false;
  }
  clear() { this.list.clear(); this.poked = true; this.active = false; }
  private entry(s: string): Entry { const n = base(parse(s).name); return FURNACES.test(n) ? { cool: -1, ticked: 0, f: { lit: 0, litTotal: 0, cook: 0, cookTotal: 0, speed: 1 } } : n === 'crafter' ? { cool: -1, ticked: 0, craft: 0 } : { cool: -1, ticked: 0 }; }
  /** в клетке поставили или убрали воронку или печь (смена свойств — та же блок-сущность, место в очереди сохраняется) */
  sync(k: string, s: string | null | undefined) {
    const was = this.list.get(k), is = !!s && TICKING.test(s);
    if (is && (!was || !!was.f !== FURNACES.test(base(parse(s!).name)) || (was.craft !== undefined) !== (base(parse(s!).name) === 'crafter'))) { this.list.delete(k); this.list.set(k, this.entry(s!)); } else if (!is) this.list.delete(k);
    this.poked = true;
  }
  /** загрузка мира: в игре порядок — как блок-сущности чанка; у нас — снизу вверх, с севера на юг, с запада на восток */
  load(cells: [string, string][]) {
    this.list.clear(); const p = cells.map(([k, s]) => [...k.split(',').map(Number), s] as [number, number, number, string]);
    p.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]); for (const [x, y, z, s] of p) this.list.set(K(x, y, z), this.entry(s)); this.poked = true;
  }

  /** Level.tickBlockEntities — по очереди: воронка — pushItemsTick, печь — serverTick */
  tick() {
    const t = this.env.time(); this.poked = false; this.active = false;
    for (const [k, h] of [...this.list]) {
      if (this.list.get(k) !== h) continue; const [x, y, z] = k.split(',').map(Number), s = this.env.get(x, y, z);
      if (!s || !TICKING.test(s)) continue;
      if (h.f) { if (this.furnaceTick(x, y, z, k, s, h.f)) this.active = true; continue; }
      if (h.craft !== undefined) { // CrafterBlockEntity.serverTick: «крафтит» гаснет через 6 тиков (setBlockAndUpdate)
        const n = h.craft - 1; if (n >= 0) { h.craft = n; if (n === 0) this.env.place(x, y, z, s.replace(/crafting=(true|false)/, 'crafting=false')); } continue; }
      h.cool--; h.ticked = t;
      if (h.cool <= 0) { h.cool = 0; if (this.tryMove(x, y, z, k, s, h)) this.active = true; }
    }
  }

  // ─── воронка ──────────────────────────────────────────────────────────
  private tryMove(x: number, y: number, z: number, k: string, s: string, h: { cool: number }) {
    const p = parse(s).props; if (h.cool > 0 || p.enabled === 'false') return false;
    const self: Cont = { parts: [{ x, y, z, k, size: 5, kind: 'hopper', block: 'hopper' }], size: 5, shulker: false, furnace: false };
    let changed = false;
    if (!this.isEmpty(self)) changed = this.eject(self, p.facing || 'down');
    if (!this.isFull(self, null)) changed = this.suck(self) || changed;
    if (changed) { h.cool = 8; this.env.changed(x, y, z); }
    return changed;
  }
  private eject(self: Cont, facing: string) {
    const me = self.parts[0], [a, b, c] = D[facing] || D.down, to = this.containerAt(me.x + a, me.y + b, me.z + c); if (!to) return false;
    const face = OPP[facing] || 'up'; if (this.isFull(to, face)) return false;
    for (let slot = 0; slot < 5; slot++) {
      const st = this.item(self, slot); if (!st) continue;
      const orig = st.count, one = this.removeOne(self, slot);
      if (this.addItem(self, to, one, face)) { this.setChanged(to); return true; }
      this.restore(self, slot, st, orig);
    }
    return false;
  }
  private suck(self: Cont) {
    const me = self.parts[0], from = this.containerAt(me.x, me.y + 1, me.z); if (!from) return false; // предметы на земле — Э7
    for (const slot of this.slots(from, 'down')) {
      const st = this.item(from, slot); if (!st || !this.canTake(from, slot, st, 'down')) continue;
      const orig = st.count, one = this.removeOne(from, slot);
      if (this.addItem(from, self, one, null)) { this.setChanged(from); return true; }
      this.restore(from, slot, st, orig);
    }
    return false;
  }

  // ─── печь (AbstractFurnaceBlockEntity.serverTick) ─────────────────────
  private recipe(block: string, id: string) { return COOK[block]?.[base(id)]; }
  private totalTime(f: Furnace, r: [string, number, number]) { return f.speed > 0 ? Math.ceil(Math.fround(r[2] / Math.fround(f.speed))) : r[2]; }
  private furnaceTick(x: number, y: number, z: number, k: string, s: string, f: Furnace) {
    const q = parse(s), block = base(q.name), c: Cont = { parts: [{ x, y, z, k, size: 3, kind: 'furnace', block }], size: 3, shulker: false, furnace: true }, me = c.parts[0];
    let changed = false, wasLit = false, isLit = false;
    if (f.lit > 0) { wasLit = true; f.lit--; isLit = f.lit > 0; }
    const fuel = this.item(c, 1), ing = this.item(c, 0);
    if (isLit || fuel && ing) {
      if (ing) {
        const r = this.recipe(block, ing.id);
        if (r) {
          const res: Item = { id: 'minecraft:' + r[0], count: r[1] }, out = this.item(c, 2);
          const can = !out || same(out, res) && out.count + res.count <= Math.min(99, maxStack(res.id)); // canBurn
          if (can) {
            if (!isLit) {
              const [burn, speed] = fuel ? FUEL[block]?.[base(fuel.id)] ?? [0, 1] : [0, 1];
              f.lit = burn; f.litTotal = burn; f.speed = speed;
              if (f.cookTotal > 0 && f.cook < f.cookTotal) { const ratio = Math.fround(f.cook / f.cookTotal); f.cookTotal = this.totalTime(f, r); f.cook = Math.ceil(Math.fround(ratio * f.cookTotal)); }
              if (burn > 0) { // consumeFuel: минус одно; кончилось — остаток (ведро от ведра лавы), иначе остаток выпадает (Э7)
                const left = fuel!.count - 1, rem = REMAINDER[base(fuel!.id)];
                this.write(me, 1, left > 0 ? { ...fuel!, count: left } : rem ? { id: 'minecraft:' + rem, count: 1 } : null);
                isLit = true; changed = true;
              }
            }
            if (isLit) {
              f.cook++;
              if (f.cook >= f.cookTotal) { // burn: результат в слот 2, мокрая губка с ведром в топливе — ведро воды, сырьё − 1
                f.cook = 0; f.cookTotal = this.totalTime(f, r);
                this.write(me, 2, out ? { ...out, count: out.count + res.count } : res);
                const fu = this.item(c, 1); if (base(ing.id) === 'wet_sponge' && fu && base(fu.id) === 'bucket') this.write(me, 1, { id: 'minecraft:water_bucket', count: 1 });
                this.write(me, 0, { ...ing, count: ing.count - 1 });
                changed = true;
              }
            } else f.cook = 0;
          } else f.cook = 0;
        }
      } else f.cook = 0;
    } else if (f.cook > 0) f.cook = Math.min(f.cookTotal, Math.max(0, f.cook - 2));
    if (wasLit !== isLit) { changed = true; this.env.place(x, y, z, s.replace(/lit=(true|false)/, 'lit=' + isLit)); }
    if (changed) this.env.changed(x, y, z);
    return changed || isLit;
  }
  /** AbstractFurnaceBlockEntity.setItem: в сырьё лёг другой предмет — готовка заново (время — по рецепту) и setChanged */
  private furnaceSet(p: Part, slot: number, it: Item | null) {
    const old = this.item1(p, slot), sameIt = !!it && it.count > 0 && !!old && same(old, it);
    this.write(p, slot, it);
    if (slot === 0 && !sameIt) { const h = this.list.get(p.k)?.f; if (h) { const r = it ? this.recipe(p.block, it.id) : undefined; h.cookTotal = r ? this.totalTime(h, r) : 200; h.cook = 0; } this.notify(p); }
  }

  // ─── крафтер (CrafterBlock.dispenseFrom) ──────────────────────────────
  /** тик сработавшего крафтера (через 4 после сигнала): рецепт по сетке, результат и остатки — в контейнер перед ним (нет — выпадают, Э7),
   *  из каждого занятого слота — минус один; «крафтит» на 6 тиков (флаг 2: соседи не узнают, но форма — наблюдатель видит) */
  crafterFire(x: number, y: number, z: number, s: string) {
    const k = K(x, y, z), me: Part = { x, y, z, k, size: 9, kind: 'crafter', block: 'crafter' }, self: Cont = { parts: [me], size: 9, shulker: false, furnace: false };
    const grid: Slot[] = Array.from({ length: 9 }, (_, i) => this.item(self, i)), r = craft(grid); if (!r) return; // нет рецепта — щелчок
    const h = this.list.get(k); if (h) h.craft = 6;
    this.env.quiet(x, y, z, s.replace(/crafting=(true|false)/, 'crafting=true'));
    const front = (parse(s).props.orientation || 'north_up').split('_')[0], [a, b, c] = D[front] || D.north;
    const out = (it: Item) => { // CrafterBlock.dispenseItem
      const into = this.containerAt(x + a, y + b, z + c), face = OPP[front]; let rest: Item | null = { ...it };
      if (into && (into.parts[0].kind === 'crafter' || it.count > Math.min(99, maxStack(it.id)))) { while (rest && this.addStack(self, into, { ...rest, count: 1 }, face) === null) rest = rest.count > 1 ? { ...rest, count: rest.count - 1 } : null; }
      else if (into) { while (rest) { const was = rest.count; rest = this.addStack(self, into, rest, face); if (rest && rest.count === was) break; } }
      // осталось — выпадает на землю (Э7)
    };
    out(r.result); for (const it of r.rest) if (it) out(it);
    for (let i = 0; i < 9; i++) { const it = this.item(self, i); if (it) this.write(me, i, { ...it, count: it.count - 1 }); }
    this.notify(me);
  }
  private disabled(p: Part): number[] { return ((this.env.data(p.k) as { disabled_slots?: number[] } | undefined)?.disabled_slots) || []; }

  // ─── раздатчик и выбрасыватель (DispenserBlock, DropperBlock) ──────────
  /** DispenserBlockEntity.getRandomSlot: случайный непустой слот (каждый следующий непустой — с шансом 1/n) */
  private randomSlot(c: Cont) { let slot = -1, odds = 1; for (let i = 0; i < c.size; i++) if (this.item(c, i) && Math.floor(this.env.random() * odds++) === 0) slot = i; return slot; }
  /** тик сработавшего раздатчика или выбрасывателя (через 4 тика после сигнала) */
  dispense(x: number, y: number, z: number, s: string) {
    const q = parse(s), k = K(x, y, z), name = base(q.name), self: Cont = { parts: [{ x, y, z, k, size: 9, kind: 'base', block: name }], size: 9, shulker: false, furnace: false }, me = self.parts[0];
    const slot = this.randomSlot(self); if (slot < 0) return; // пусто — щелчок (звук)
    const st = this.item(self, slot)!, facing = q.props.facing || 'north', [a, b, c] = D[facing] || D.north, fx = x + a, fy = y + b, fz = z + c;
    let rest: Item | null;
    if (name === 'dropper') { // DropperBlock.dispenseFrom: контейнер перед ним — переложить один; нет — выбросить (предмет на земле — Э7)
      const into = this.containerAt(fx, fy, fz);
      if (!into) rest = { ...st, count: st.count - 1 };
      else rest = this.addItem(self, into, { id: st.id, count: 1, components: st.components }, OPP[facing]) ? { ...st, count: st.count - 1 } : st;
    } else rest = this.behavior(self, st, fx, fy, fz);
    this.write(me, slot, rest); this.notify(me); // setItem → setChanged
  }
  /** DispenseItemBehavior: вёдра (вылить, набрать), костная мука; остальное — выбросить (на землю — Э7) */
  private behavior(self: Cont, st: Item, x: number, y: number, z: number): Item | null {
    const id = base(st.id), front = this.env.get(x, y, z), f = front ? parse(front) : null, fn = f ? base(f.name) : undefined;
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

  // ─── контейнеры (Container, CompoundContainer, WorldlyContainer) ───────
  /** HopperBlockEntity.getContainerAt: блок-сущность-контейнер; двойной сундук — оба (правая половина первой), «заблокирован» — не важно */
  containerAt(x: number, y: number, z: number): Cont | null {
    const s = this.env.get(x, y, z); if (!s) return null; const n = base(parse(s).name);
    if (!/^(chest|trapped_chest|barrel|hopper|dispenser|dropper|furnace|blast_furnace|smoker|crafter)$|(^|_)shulker_box$/.test(n)) return null; // стойка, компостер — позже
    const kind: Kind = n === 'hopper' ? 'hopper' : FURNACES.test(n) ? 'furnace' : n === 'crafter' ? 'crafter' : 'base';
    const one = (X: number, Y: number, Z: number, st: string): Part => ({ x: X, y: Y, z: Z, k: K(X, Y, Z), size: slotsOf(st), kind, block: n });
    const me = one(x, y, z, s);
    if (n === 'chest' || n === 'trapped_chest') {
      const d = chestPartner(s), q = parse(s).props;
      if (d) { const X = x + d[0], Z = z + d[1], ns = this.env.get(X, y, Z), o = ns && parse(ns);
        if (o && base(o.name) === n && o.props.type !== 'single' && o.props.type !== q.type && o.props.facing === q.facing) {
          const other = one(X, y, Z, ns!), parts = q.type === 'right' ? [me, other] : [other, me]; return { parts, size: 54, shulker: false, furnace: false }; } }
    }
    return { parts: [me], size: me.size, shulker: /shulker_box$/.test(n), furnace: kind === 'furnace' };
  }
  /** WorldlyContainer.getSlotsForFace: печь — снизу результат и топливо, сверху сырьё, сбоку топливо; остальные — все слоты по порядку */
  private slots(c: Cont, face: string | null): number[] {
    if (c.furnace && face) return face === 'down' ? [2, 1] : face === 'up' ? [0] : [1];
    return Array.from({ length: c.size }, (_, i) => i);
  }
  /** canPlaceItem (+ canPlaceItemThroughFace): печь — в результат нельзя, в топливо — топливо или ведро (если там не ведро); шалкер в шалкер — нет */
  private canPlace(c: Cont, slot: number, it: Item) {
    if (c.shulker) return !isShulker(it.id);
    if (c.parts[0].kind === 'crafter') { // CrafterBlockEntity.canPlaceItem: не в отключённый, не в полный; в занятый — только если дальше нет пустого или меньшей такой же стопки
      const p = c.parts[0], dis = this.disabled(p); if (dis.includes(slot)) return false;
      const cur = this.item(c, slot); if (!cur) return true; if (cur.count >= maxStack(cur.id)) return false;
      for (let i = slot + 1; i < 9; i++) { if (dis.includes(i)) continue; const o = this.item(c, i); if (!o || o.count < cur.count && same(o, cur)) return false; }
      return true;
    }
    if (!c.furnace) return true;
    if (slot === 2) return false; if (slot !== 1) return true;
    const cur = this.item(c, 1); return !!FUEL[c.parts[0].block]?.[base(it.id)] || base(it.id) === 'bucket' && !(cur && base(cur.id) === 'bucket');
  }
  /** canTakeItemThroughFace: из топлива печи снизу — только пустое ведро и ведро воды */
  private canTake(c: Cont, slot: number, it: Item, face: string) { return !(c.furnace && face === 'down' && slot === 1) || BOTTOM.has(base(it.id)); }
  private at(c: Cont, slot: number): [Part, number] { const a = c.parts[0]; return slot >= a.size ? [c.parts[1], slot - a.size] : [a, slot]; }
  private item1(p: Part, s: number): Item | null { const st = this.env.data(p.k)?.Items?.find(i => i.Slot === s); return st && st.count > 0 ? st : null; }
  private item(c: Cont, slot: number): Item | null { const [p, s] = this.at(c, slot); return this.item1(p, s); }
  private write(p: Part, slot: number, it: Item | null) {
    const d = this.env.data(p.k) || {}, items: Stack[] = (d.Items || []).filter(i => i.Slot !== slot && i.count > 0);
    if (it && it.count > 0) items.push({ Slot: slot, id: it.id, count: it.count, ...(it.components !== undefined ? { components: it.components } : {}) });
    items.sort((a, b) => a.Slot - b.Slot);
    const { Items: _, ...rest } = d; this.env.setData(p.k, items.length || Object.keys(rest).length ? { ...rest, Items: items } : null);
  }
  /** Container.setItem: сундук и прочие — setChanged, воронка — нет, печь — своё */
  private setItem(p: Part, slot: number, it: Item | null) {
    if (p.kind === 'furnace') return this.furnaceSet(p, slot, it);
    if (p.kind === 'crafter') { const dis = this.disabled(p); if (dis.includes(slot)) { const d = this.env.data(p.k) || {}; this.env.setData(p.k, { ...d, disabled_slots: dis.filter(i => i !== slot) } as Container); this.notify(p); } } // CrafterBlockEntity.setItem: отключённый — включить
    this.write(p, slot, it); if (p.kind !== 'hopper') this.notify(p);
  }
  private notify(p: Part) { this.env.changed(p.x, p.y, p.z); }
  /** setChanged контейнера: у двойного сундука — обе половины */
  private setChanged(c: Cont) { for (const p of c.parts) this.notify(p); }
  private isEmpty(c: Cont) { for (const p of c.parts) if (this.env.data(p.k)?.Items?.some(i => i.count > 0)) return false; return true; }
  /** HopperBlockEntity.isFullContainer (по слотам этой стороны) / inventoryFull: во всех слотах полные стопки */
  private isFull(c: Cont, face: string | null) { for (const s of this.slots(c, face)) { const it = this.item(c, s); if (!it || it.count < maxStack(it.id)) return false; } return true; }
  /** removeItem(slot, 1): у сундука, печи и прочих — setChanged, у воронки — нет */
  private removeOne(c: Cont, slot: number): Item {
    const [p, s] = this.at(c, slot), st = this.item(c, slot)!; this.write(p, s, { ...st, count: st.count - 1 }); if (p.kind !== 'hopper') this.notify(p);
    return { id: st.id, count: 1, components: st.components };
  }
  /** не влезло — вернуть как было (было 1 — это setItem) */
  private restore(c: Cont, slot: number, st: Item, orig: number) {
    const [p, s] = this.at(c, slot); if (orig === 1) this.setItem(p, s, { ...st, count: 1 }); else this.write(p, s, { ...st, count: orig });
  }
  /** HopperBlockEntity.addItem + tryMoveInItem: в первый слот (этой стороны), куда влезает (пустой — положить, такой же — прибавить) */
  private addItem(from: Cont, to: Cont, it: Item, face: string | null) { return this.addStack(from, to, it, face) === null; }
  /** HopperBlockEntity.addItem со стопкой: по слотам, пока не кончится; пустой — вся стопка (лишнее сверх размера пропадает, как в игре),
   *  такой же — сколько влезет. Остаток или null — всё легло */
  private addStack(from: Cont, to: Cont, it: Item, face: string | null): Item | null {
    let rest: Item | null = it;
    for (const slot of this.slots(to, face)) {
      if (!rest) break; if (!this.canPlace(to, slot, rest)) continue;
      const [p, s] = this.at(to, slot), cur = this.item(to, slot), wasEmpty = this.isEmpty(to); let ok = false;
      if (!cur) { this.setItem(p, s, { ...rest, count: Math.min(rest.count, Math.min(99, maxStack(rest.id))) }); rest = null; ok = true; }
      else if (same(cur, rest) && cur.count <= maxStack(cur.id)) { const n = Math.min(rest.count, maxStack(cur.id) - cur.count); if (n > 0) { this.write(p, s, { ...cur, count: cur.count + n }); rest = rest.count - n > 0 ? { ...rest, count: rest.count - n } : null; ok = true; } }
      if (!ok) continue;
      if (wasEmpty && p.kind === 'hopper') { const h = this.list.get(p.k), f = from.parts[0];
        if (h && h.cool <= 8) { const fh = f.kind === 'hopper' ? this.list.get(f.k) : undefined; h.cool = 8 - (fh && h.ticked >= fh.ticked ? 1 : 0); } }
      this.setChanged(to);
    }
    return rest;
  }
}
