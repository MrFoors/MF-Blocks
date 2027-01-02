// Блок-сущности с предметами — как в игре, каждый тик мира (после сущностей, ServerLevel.tickBlockEntities) по очереди постановки. Здесь — общее: очередь тиков и правила
// контейнеров (взять, положить, вернуть, кого оповестить). Чем отличается воронка, печь, стойка… — в их файлах, block/entity/ (список — list.ts).
// Каждая смена содержимого — «setChanged» в тех же местах, что в игре: компараторы рядом узнают. Полка (ShelfBlockEntity) — три слота, как сундук.
import type { Ent } from '../entity/base.ts';
import { CART_SLOTS } from '../entity/minecart.ts';
import { K, base, same, type Box, type Cont, type Entry, type Env, type Ground, type Item, type Part } from './block/entity/box.ts';
import { drain, empty, hiveAt, isHive, type Why } from './block/entity/beehive.ts';
import { holds, isHeart, release, struck } from './block/entity/creakingHeart.ts';
import { isCampfire, place as roast } from './block/entity/campfire.ts';
import { fire } from './block/entity/crafter.ts';
import { dispense } from './block/entity/dispenser.ts';
import { furnace, furnaceXp, type Furnace } from './block/entity/furnace.ts';
import { cartSuck, touched } from './block/entity/hopper.ts';
import { respond, shriek } from './block/entity/sculk.ts';
import { feed, sculkCatalyst } from './block/entity/sculkCatalyst.ts';
import { insertKey } from './block/entity/vault.ts';
import { boxOf, cart } from './block/entity/list.ts';
import { parse } from './blocks.ts';
import { CHESTS, chestPartner, maxStack, slotsOf, type Container, type Stack } from './containers.ts';

const TICKING = /^minecraft:(beacon|daylight_detector|conduit|hopper|furnace|blast_furnace|smoker|crafter|brewing_stand|beehive|bee_nest|spawner|campfire|soul_campfire|(calibrated_)?sculk_sensor|sculk_shrieker|sculk_catalyst)\b|^minecraft:creaking_heart\[.*state=(awake|dormant)|^minecraft:potent_sulfur\[.*state=(wet|dormant|erupting|continuous)|^minecraft:jukebox\[(.*,)?has_record=true/;
/** у блока есть тикер (getTicker): воронка, печи, крафтер, стойка; проигрыватель — пока в нём пластинка */
export const ticking = (s: string | null | undefined) => !!s && (TICKING.test(s) || /^minecraft:(trial_spawner|vault)\b/.test(s));
const HOLDS = /^(barrel|hopper|dispenser|dropper|furnace|blast_furnace|smoker|crafter|brewing_stand|chiseled_bookshelf|jukebox|composter)$|(^|_)shulker_box$|_shelf$/;

export class BlockEntities {
  /** в порядке постановки (Level.blockEntityTickers) */ private list = new Map<string, Entry>(); /** тот же список массивом — для обхода; null — список менялся */ private row: [string, Entry][] | null = null; private poked = true; private active = false; env: Env;
  constructor(env: Env) { this.env = env; }
  get size() { return this.list.size; }
  has(k: string) { return this.list.has(k); }
  entry(k: string) { return this.list.get(k); }
  /** что-то в мире или в содержимом поменялось — есть смысл проверить */
  poke() { this.poked = true; }
  /** есть работа: воронка перезаряжается, печь горит или остывает, что-то сдвинулось в прошлом тике или мир поменялся */
  get busy() { if (!this.list.size) return false; if (this.poked || this.active) return true; for (const h of this.list.values()) if (h.box.busy?.(h)) return true; return false; }
  clear() { this.list.clear(); this.row = null; this.poked = true; this.active = false; }
  private part(k: string, s: string): Part { const [x, y, z] = k.split(',').map(Number), n = base(parse(s).name); return { x, y, z, k, size: slotsOf(s), box: boxOf(n), block: n }; }
  private add(k: string, s: string) { const p = this.part(k, s); this.row = null; this.list.set(k, { box: p.box, cool: -1, ticked: 0, own: p.box.load?.(this, p), x: p.x, y: p.y, z: p.z }); }
  /** в клетке поставили или убрали (смена свойств — та же блок-сущность, место в очереди сохраняется) */
  sync(k: string, s: string | null | undefined) {
    this.poked = true; if (!ticking(s)) { const h = this.list.get(k); if (this.list.delete(k)) this.row = null; if (h?.box.gone) h.box.gone(this, { ...this.part(k, 'minecraft:air'), box: h.box }, h.own); return; } const was = this.list.get(k); if (was?.box === boxOf(parse(s!).name)) return; this.list.delete(k); this.add(k, s!);
  }
  /** кусок засыпает: забрать его тикающие блоки как есть (печь горит, воронка перезаряжается) и вернуть потом */
  cut(mine: (k: string) => boolean) { const out = [...this.list].filter(([k]) => mine(k)); for (const [k] of out) this.list.delete(k); this.row = null; return out; }
  paste(l: ReturnType<BlockEntities['cut']>) { this.row = null; for (const [k, e] of l) { this.list.set(k, e); e.box.again?.(this, e); } if (l.length) this.poked = true; }
  /** данные клетки поменялись снаружи (вставка, история); hand — из окна */
  dataSet(k: string, hand?: { was?: Container }) { this.poked = true; const [x, y, z] = k.split(',').map(Number), s = this.env.get(x, y, z); if (!s) return; const p = this.part(k, s); p.box.data?.(this, p, s, parse(s).props, hand); }
  /** загрузка мира: тикают в порядке cells (в игре — как блок-сущности добавлены в мир; в сцене — порядок постановки) */
  load(cells: [string, string][]) { this.list.clear(); this.row = null; for (const [k, s] of cells) this.add(k, s); this.poked = true; }
  /** далеко ли от игрока (дальность симуляции) */ far?: (x: number, z: number) => boolean;
  /** Level.tickBlockEntities: дальше дальности симуляции не тикают (shouldTickBlocksAt) */
  tick() {
    this.poked = false; this.active = false; let cx = NaN, cz = NaN, off = false; // соседи по списку — почти всегда из одного чанка
    for (const [k, h] of this.row ??= [...this.list]) {
      if (this.far) { const a = h.x >> 4, b = h.z >> 4; if (a !== cx || b !== cz) { cx = a; cz = b; off = this.far(h.x, h.z); } if (off) continue; }
      if (this.list.get(k) !== h || h.box.idle?.(h)) continue; const s = this.env.get(h.x, h.y, h.z) ?? null; if (s !== h.s || h.p === undefined) { h.s = s; h.p = ticking(s) ? this.part(k, s!) : null; }
      if (h.p && h.box.tick?.(this, h.p, s!, h)) this.active = true;
    }
  }

  // ─── что спрашивает ядро ───
  /** предмет коснулся воронки; eb — его коробка */
  entityInside(x: number, y: number, z: number, e: Ground, eb: number[]) { if (touched(this, x, y, z, e, eb)) this.active = true; }
  /** вагонетка с воронкой тянет предмет */
  cartSuck(id: number, x: number, y: number, z: number) { return cartSuck(this, this.cart(id, 'hopper_minecart'), x, y, z); }
  /** улей в клетке — для пчелы */
  hive(x: number, y: number, z: number) { const k = K(x, y, z), s = this.env.get(x, y, z); return isHive(s) && this.list.has(k) ? hiveAt(this, this.part(k, s!)) : null; }
  /** сердце скрипуна в клетке — для него самого */
  heart(x: number, y: number, z: number) { const k = K(x, y, z), s = this.env.get(x, y, z); if (!isHeart(s) || !this.list.has(k)) return null; const p = this.part(k, s!); return { holds: (id: number) => holds(this, p, id), struck: () => struck(this, p), smash: () => release(this, p, true) }; }
  /** забрать мёд: улей пуст, пчёлы вылетают; null — мёда нет */
  drain(x: number, y: number, z: number, why: Why | null) { const s = this.env.get(x, y, z); if (!isHive(s) || !/honey_level=5/.test(s!)) return null; const p = this.part(K(x, y, z), s!); if (why) return drain(this, p, s!, why); this.env.place(x, y, z, s!.replace('honey_level=5', 'honey_level=0')); return []; }
  /** пчёл — вон (огонь, взрыв); own — улья уже нет: пчёлы, взятые заранее (s — каким был) */
  evict(x: number, y: number, z: number, s = this.env.get(x, y, z), own?: any) { return isHive(s) ? empty(this, this.part(K(x, y, z), s!), s!, 'rush', own) : []; }
  /** положить еду на костёр */
  roast(x: number, y: number, z: number, it: Item) { const s = this.env.get(x, y, z); if (!isCampfire(s)) return false; const k = K(x, y, z); if (!this.list.has(k)) this.sync(k, s); this.poked = true; return roast(this, this.part(k, s!), it); }
  /** нажали предметом на хранилище */
  key(x: number, y: number, z: number, it: Item) { const s = this.env.get(x, y, z), k = K(x, y, z); if (!s || !this.list.has(k)) return; this.poked = true; insertKey(this, this.part(k, s), s, it); }
  /** крикун в клетке: закричать из-за who (наступил) или ответить, когда крик кончился */
  shriek(x: number, y: number, z: number, who?: Ent | null) { const k = K(x, y, z), s = this.env.get(x, y, z); if (!s || !this.list.has(k)) return; const p = this.part(k, s); if (who === undefined) respond(this, p); else shriek(this, p, who); }
  /** рядом (до 8 блоков) кто-то умер в точке at: ближайший катализатор забирает опыт — true; xp — сколько его */
  bloom(at: number[], xp: () => number) {
    const c = at.map(Math.floor); let best: Part | null = null, least = 65; for (const [k, h] of this.list) { if (h.box !== sculkCatalyst) continue; const [x, y, z] = k.split(',').map(Number), d = (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2; if (d >= 65) continue;
      const q = (x + .5 - at[0]) ** 2 + (y + .5 - at[1]) ** 2 + (z + .5 - at[2]) ** 2; if (!best || q < least) { least = q; best = this.part(k, this.env.get(x, y, z)!); } }
    if (!best) return false; feed(this, best, [at[0], at[1] + .5, at[2]].map(Math.floor) as [number, number, number], xp()); this.poked = true; return true;
  }
  crafterFire(x: number, y: number, z: number, s: string) { fire(this, this.part(K(x, y, z), s), s); }
  dispense(x: number, y: number, z: number, s: string) { dispense(this, this.part(K(x, y, z), s), s); }
  private furnace(k: string) { const h = this.list.get(k); return h?.box === furnace ? h.own as Furnace : undefined; }
  /** из чего приготовлено то, что ещё не забрали */ furnaceUsed(k: string) { return [...this.furnace(k)?.used?.keys() ?? []]; }
  furnaceXp(k: string, block: string, rnd: () => number) { return furnaceXp(this.furnace(k), block, rnd); }
  /** [осталось гореть, всего гореть, готовится, всего готовить] (окно печи — огонёк и стрелка) */
  furnaceState(k: string) { const f = this.furnace(k); return f ? [f.lit, f.litTotal, f.cook, f.cookTotal] : null; }

  // ─── контейнеры (Container, CompoundContainer, WorldlyContainer) ───
  private cart(id: number, type: string): Part { return { x: 0, y: 0, z: 0, k: 'cart:' + id, size: CART_SLOTS[type] ?? 27, box: cart, block: type }; }
  /** HopperBlockEntity.getContainerAt: блок-сущность-контейнер; двойной сундук — оба (правая половина первой), «заблокирован» — не важно; нет блока — сущность-контейнер в клетке */
  containerAt(x: number, y: number, z: number, c = [x + .5, y + .5, z + .5]): Cont | null {
    const s = this.env.get(x, y, z), n = s ? base(parse(s).name) : '';
    if (!s || !CHESTS.test(n) && !HOLDS.test(n)) {
      const es = this.env.carts?.([c[0] - .5, c[1] - .5, c[2] - .5, c[0] + .5, c[1] + .5, c[2] + .5]) ?? []; if (!es.length) return null; // getEntityContainer
      const e = es.length > 1 ? es[Math.floor(this.env.random() * es.length)] : es[0], p = this.cart(e.id, e.type); return { parts: [p], size: p.size };
    }
    const me = this.part(K(x, y, z), s), d = CHESTS.test(n) && chestPartner(s); if (me.box.single) me.size = 1; // компостер — один слот (вход или мука)
    if (d) { const X = x + d[0], Z = z + d[1], ns = this.env.get(X, y, Z), o = ns && parse(ns), q = parse(s).props; if (o && base(o.name) === n && o.props.type !== 'single' && o.props.type !== q.type && o.props.facing === q.facing) { const other = this.part(K(X, y, Z), ns!); return { parts: q.type === 'right' ? [me, other] : [other, me], size: 54 }; } }
    return { parts: [me], size: me.size };
  }
  /** WorldlyContainer.getSlotsForFace; у обычных — все слоты по порядку */
  slots(c: Cont, face: string | null): number[] { return c.parts[0].box.slots?.(this, c, face) ?? Array.from({ length: c.size }, (_, i) => i); }
  anyEmpty(c: Cont) { for (let i = 0; i < c.size; i++) if (!this.item(c, i)) return true; return false; }
  isEmpty(c: Cont) { for (const p of c.parts) if (this.env.data(p.k)?.Items?.some(i => i.count > 0)) return false; return true; }
  /** isFullContainer (по слотам этой стороны), inventoryFull: во всех слотах полные стопки */
  isFull(c: Cont, face: string | null) { for (const s of this.slots(c, face)) { const it = this.item(c, s); if (!it || it.count < maxStack(it.id)) return false; } return true; }
  private at(c: Cont, slot: number): [Part, number] { const a = c.parts[0]; return slot >= a.size ? [c.parts[1], slot - a.size] : [a, slot]; }
  item(c: Cont, slot: number): Item | null { const [p, s] = this.at(c, slot); return this.read(p, s); }
  read(p: Part, slot: number): Item | null { if (p.box.read) return p.box.read(this, p, slot); const st = this.env.data(p.k)?.Items?.find(i => i.Slot === slot); return st && st.count > 0 ? st : null; }
  write(p: Part, slot: number, it: Item | null) {
    if (p.box.write) return p.box.write(this, p, slot, it); const { Items, ...rest } = this.env.data(p.k) || {} as Container, items: Stack[] = (Items || []).filter(i => i.Slot !== slot && i.count > 0);
    if (it && it.count > 0) items.push({ Slot: slot, id: it.id, count: it.count, ...(it.components !== undefined ? { components: it.components } : {}) });
    items.sort((a, b) => a.Slot - b.Slot); this.env.setData(p.k, items.length || Object.keys(rest).length ? { ...rest, Items: items } : null);
  }
  /** Container.setItem */
  set(p: Part, slot: number, it: Item | null) { if (p.box.set) return p.box.set(this, p, slot, it); this.write(p, slot, it); if (!p.box.hush) this.notify(p); }
  /** BlockEntity.setChanged */
  notify(p: Part) { if (!p.box.mute) this.env.changed(p.x, p.y, p.z); }
  /** у двойного сундука — обе половины */
  setChanged(c: Cont) { for (const p of c.parts) this.notify(p); }
  /** removeItem(slot, 1) */
  removeOne(c: Cont, slot: number): Item {
    const [p, s] = this.at(c, slot), st = this.item(c, slot)!; if (p.box.take) { p.box.take(this, p, s, c); return { ...st }; }
    this.write(p, s, { ...st, count: st.count - 1 }); if (!p.box.hush) this.notify(p); return { id: st.id, count: 1, components: st.components };
  }
  /** не влезло — вернуть как было (была одна — это setItem); компостер уже опустошён */
  restore(c: Cont, slot: number, st: Item) { const [p, s] = this.at(c, slot); if (p.box.single) return; if (st.count === 1 || p.box.whole) this.set(p, s, { ...st }); else this.write(p, s, { ...st }); }
  /** HopperBlockEntity.addItem, tryMoveInItem: по слотам этой стороны, пока не кончится; пустой — вся стопка (лишнее сверх размера пропадает, как в игре), такой же — сколько влезет.
   *  Остаток или null — всё легло */
  addStack(from: Cont | null, to: Cont, it: Item, face: string | null): Item | null {
    const { box } = to.parts[0]; let rest: Item | null = it;
    for (const slot of this.slots(to, face)) {
      if (!rest) break; if (box.canPlace?.(this, to, slot, rest) === false) continue; if (box.single) { this.set(to.parts[0], 0, { ...rest, count: 1 }); to.used = true; return rest.count > 1 ? { ...rest, count: rest.count - 1 } : null; }
      const [p, s] = this.at(to, slot), cur = this.item(to, slot), wasEmpty = this.isEmpty(to), max = maxStack(rest.id);
      if (!cur) { this.set(p, s, { ...rest, count: Math.min(rest.count, Math.min(99, max)) }); rest = null; }
      else { const n = same(cur, rest) ? Math.min(rest.count, max - cur.count) : 0; if (n <= 0) continue; this.write(p, s, { ...cur, count: cur.count + n }); rest = rest.count > n ? { ...rest, count: rest.count - n } : null; }
      if (wasEmpty) p.box.filled?.(this, p, from?.parts[0]); this.setChanged(to);
    }
    return rest;
  }
}
export type { Box };
