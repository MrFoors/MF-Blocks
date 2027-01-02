// Инвентарь игрока и окна со слотами — как Inventory, AbstractContainerMenu, InventoryMenu, CraftingMenu, ResultSlot в игре. Без браузера.
// Слоты инвентаря: 0…8 — хотбар, 9…35 — остальные 27, 36…39 — броня (ботинки, поножи, нагрудник, шлем), 40 — вторая рука.
// Стопка не меняется на месте: любая правка — новая (или null — пусто)
import { charmsOf } from './charms.ts';
import { maxStack } from '../world/containers.ts';
import { craft } from '../world/crafting.ts';
import { chosen, isBundle, stow, unstow } from '../world/bundle.ts';

export type It = { id: string, count: number, components?: unknown };
type M = It | null;
export const OFFHAND = 40, SIZE = 41;
export const bare = (id: string) => id.replace(/^minecraft:/, '');
/** переливается всегда (enchantment_glint_override в Items) */
export const SHINY = /^(enchanted_golden_apple|enchanted_book|written_book|experience_bottle|nether_star|end_crystal|debug_stick)(?![a-z_])/;
/** переливается ли предмет (ItemStack.hasFoil): особый или зачарованный */
export const shines = (it: { id: string, components?: unknown } | null | undefined) => { if (!it) return false; const c = (it.components ?? {}) as Record<string, any>, e = c['minecraft:enchantments'] ?? c.enchantments;
  return c['minecraft:enchantment_glint_override'] ?? (SHINY.test(bare(it.id)) || !!c['minecraft:lodestone_tracker'] || !!e && Object.keys(e.levels ?? e).length > 0); };
export const same = (a: It, b: It) => a.id === b.id && JSON.stringify(a.components ?? null) === JSON.stringify(b.components ?? null);
const max = (it: It) => Math.min(99, maxStack(it.id)), n = (it: It, count: number): M => count > 0 ? { ...it, count } : null;
/** куда надевается (Equippable.slot): 39 шлем, 38 нагрудник, 37 поножи, 36 ботинки, 40 вторая рука; −1 — никуда. ponytail: по имени — выгрузить компонент equippable, когда появится броня */
export function equipSlot(id: string) {
  const s = bare(id);
  return /_helmet$|_skull$|^(zombie|player|creeper|dragon|piglin)_head$|^carved_pumpkin$/.test(s) ? 39 : /_chestplate$|^elytra$/.test(s) ? 38 : /_leggings$/.test(s) ? 37 : /_boots$/.test(s) ? 36 : s === 'shield' ? OFFHAND : -1;
}

export class Inv {
  items: M[] = Array(SIZE).fill(null); selected = 0; /** выживание: броню с «Проклятием несъёмности» не снять (ArmorSlot.mayPickup) */ strict = false;
  /** Inventory.add: в выбранный слот, вторую руку, остальные такие же стопки, потом в первый пустой; вернёт, что не влезло */
  add(it: It): M {
    let left = it.count;
    const room = (i: number) => { const c = this.items[i]; return !!c && same(c, it) && c.count < max(c); };
    while (left > 0) {
      let i = room(this.selected) ? this.selected : room(OFFHAND) ? OFFHAND : -1;
      for (let j = 0; i < 0 && j < 36; j++) if (room(j)) i = j;
      for (let j = 0; i < 0 && j < 36; j++) if (!this.items[j]) i = j;
      if (i < 0) break;
      const have = this.items[i]?.count ?? 0, k = Math.min(left, max(it) - have); this.items[i] = { ...it, count: have + k }; left -= k;
    }
    return n(it, left);
  }
  /** убрать k штук из слота */
  shrink(i: number, k = 1) { const c = this.items[i]; if (c) this.items[i] = n(c, c.count - k); }
  /** первый слот с таким предметом (стрела для лука: сначала вторая рука, потом хотбар и остальное — Player.getProjectile) */
  find(test: (id: string) => boolean) { for (const i of [OFFHAND, ...Array(36).keys()]) { const c = this.items[i]; if (c && test(bare(c.id))) return i; } return -1; }
}

/** слот окна (Slot): place — можно ли положить, max — сколько влезет, take — забрали; result — слот результата: берётся целиком, положить нельзя */
export type Slot = { get(): M, set(v: M): void, place?(it: It): boolean, max?(it: It): number, take?(it: It): void, result?: boolean, /** взять нельзя (Slot.mayPickup: не хватает уровней) */ locked?(): boolean, /** слот «выбросить» творческого окна: Shift — очистить весь инвентарь */ clear?(): void };
export const invSlot = (inv: Inv, i: number): Slot => ({ get: () => inv.items[i], set: v => { inv.items[i] = v; },
  ...(i >= 36 && i < 40 ? { place: (it: It) => equipSlot(it.id) === i, max: () => 1, locked: () => inv.strict && !!charmsOf(inv.items[i]).binding_curse } : {}) }); // ArmorSlot: только своя броня, одна
/** куда уходит стопка по Shift: отрезки слотов [от, до, с конца], по очереди, пока что-то не сдвинулось */
export type Route = [number, number, boolean?][];

export class Menu {
  /** звук мешка: insert, insert_fail, remove_one (client/inv.ts) */ static heard: (what: string) => void = () => { }; /** взял готовое из сетки крафта */ static crafted: (it: It, grid: (It | null)[], /** номер рецепта */ i: number) => void = () => { }; /** можно ли по этому рецепту (правило limited_crafting) */ static allowed: (i: number) => boolean = () => true;
  slots: Slot[]; carried: M = null; private inv: Inv; private drop: (it: It) => void; private route: (i: number, it: It) => Route;
  constructor(inv: Inv, slots: Slot[], route: (i: number, it: It) => Route, drop: (it: It) => void) { this.inv = inv; this.slots = slots; this.route = route; this.drop = drop; }
  private cap(s: Slot, it: It) { return Math.min(max(it), s.max?.(it) ?? 99); }
  private may(s: Slot, it: It) { return !s.result && (s.place?.(it) ?? true); }
  /** Slot.safeInsert: положить до k штук, вернёт остаток */
  private insert(s: Slot, it: It, k: number): M {
    const c = s.get(), q = Math.min(k, it.count, this.cap(s, it) - (c?.count ?? 0)); if (q <= 0 || !this.may(s, it) || c && !same(c, it)) return it;
    s.set({ ...it, count: (c?.count ?? 0) + q }); return n(it, it.count - q);
  }
  /** Slot.tryRemove + onTake: взять до k; из результата — только всё сразу */
  private take(s: Slot, k: number, room = 99): M {
    const c = s.get(); if (!c || s.locked?.()) return null; if (s.result) { if (room < c.count) return null; k = c.count; }
    const q = Math.min(k, room, c.count); if (q <= 0) return null; const got = { ...c, count: q };
    if (!s.result) s.set(n(c, c.count - q)); s.take?.(got); return got;
  }
  /** щелчок мешком или по мешку (BundleItem.overrideStackedOnOther, overrideOtherStackedOnMe): левая — положить, правая — достать; false — обычный щелчок */
  private bag(i: number, right: boolean) {
    const s = this.slots[i], c = s.get(), h = this.carried, pick = chosen.i; chosen.i = -1;
    if (isBundle(h) && !right && c) { // мешком по предмету: влезло — забрал из слота
      const [b, k] = s.locked?.() || s.result && stow(h!, c)[1] < c.count ? [h!, 0] : stow(h!, c); if (k) { this.take(s, k); this.carried = b; } Menu.heard(k ? 'insert' : 'insert_fail'); return true; }
    if (isBundle(h) && right && !c) { const [b, got] = unstow(h!); if (!got) return true; const l = this.insert(s, got, got.count); // не легло — обратно в мешок
      if (l) this.carried = stow(b, l)[0]; else { this.carried = b; Menu.heard('remove_one'); } return true; }
    if (!isBundle(c) || !!h === right) return false; const mine = this.may(s, c!); // слот результата и чужие — не трогаем (allowModification)
    if (h) { const [b, k] = mine ? stow(c!, h) : [c!, 0]; if (k) { s.set(b); this.carried = n(h, h.count - k); } Menu.heard(k ? 'insert' : 'insert_fail'); return true; }
    if (mine) { const [b, got] = unstow(c!, pick); if (got) { s.set(b); this.carried = got; Menu.heard('remove_one'); } } return true;
  }
  /** PICKUP: левая (right = false) или правая кнопка */
  click(i: number, right = false) {
    if (this.bag(i, right)) return; const s = this.slots[i], c = s.get(), h = this.carried;
    if (!c) { if (h) this.carried = this.insert(s, h, right ? 1 : h.count); return; }
    if (!h) { this.carried = this.take(s, right ? Math.ceil(c.count / 2) : c.count); return; }
    if (this.may(s, h)) {
      if (same(c, h)) this.carried = this.insert(s, h, right ? 1 : h.count);
      else if (h.count <= this.cap(s, h)) { s.set(h); this.carried = c; s.take?.(c); }
    } else if (same(c, h)) { const got = this.take(s, c.count, max(h) - h.count); if (got) this.carried = { ...h, count: h.count + got.count }; }
  }
  /** взять ровно k штук (выбор пальцем) */
  grab(i: number, k: number) { if (!this.carried) this.carried = this.take(this.slots[i], k); }
  /** выбросил сам, а не выпало лишнее (статистика) */ static threw: (it: It) => void = () => { }; private throw(it: It) { Menu.threw(it); this.drop(it); }
  /** мимо окна: выбросить всё взятое (правая — одну штуку) */
  out(right = false) { const h = this.carried; if (!h) return; this.throw({ ...h, count: right ? 1 : h.count }); this.carried = right ? n(h, h.count - 1) : null; }
  /** moveItemStackTo: сначала к таким же, потом в один пустой; вернёт остаток */
  private move(it: M, [a, b, back]: Route[number]): M {
    const ord = Array.from({ length: b - a }, (_, i) => back ? b - 1 - i : a + i);
    if (it && max(it) > 1) for (const i of ord) { const s = this.slots[i], c = s.get(); if (!it) break; if (!c || !same(c, it) || s.result) continue; const q = Math.min(it.count, this.cap(s, c) - c.count); if (q > 0) { s.set({ ...c, count: c.count + q }); it = n(it, it.count - q); } }
    if (it) for (const i of ord) { const s = this.slots[i]; if (s.get() || !this.may(s, it)) continue; const q = Math.min(it.count, this.cap(s, it)); s.set({ ...it, count: q }); it = n(it, it.count - q); break; }
    return it;
  }
  /** QUICK_MOVE (Shift + щелчок): повторяет, пока в слоте тот же предмет и он уходит (результат крафта — сколько хватит) */
  quick(i: number) {
    const s = this.slots[i], first = s.get(); if (!first || s.locked?.()) return;
    for (let g = 0; g < 1000; g++) {
      const c = s.get(); if (!c || c.id !== first.id) return; let left: M = c;
      for (const r of this.route(i, c)) { left = this.move(c, r); if (left?.count !== c.count) break; }
      if (left?.count === c.count) return;
      if (s.result) { s.take?.(c); if (left) this.drop(left); } else { s.set(left); s.take?.({ ...c, count: c.count - (left?.count ?? 0) }); }
    }
  }
  /** SWAP: цифра 1…9 (или вторая рука — 40) над слотом */
  swap(i: number, h: number) {
    const s = this.slots[i], a = this.inv.items[h], c = s.get(); if (!a && !c || s.locked?.()) return;
    if (!a) { this.inv.items[h] = c; if (!s.result) s.set(null); s.take?.(c!); return; }
    if (!this.may(s, a)) return; const m = this.cap(s, a);
    if (!c) { s.set({ ...a, count: Math.min(a.count, m) }); this.inv.items[h] = n(a, a.count - m); return; }
    if (a.count > m) { this.inv.items[h] = n(a, a.count - m); s.set({ ...a, count: m }); s.take?.(c); const l = this.inv.add(c); if (l) this.drop(l); }
    else { this.inv.items[h] = c; s.set(a); s.take?.(c); }
  }
  /** THROW (Q над слотом): одну штуку или всё */
  toss(i: number, all: boolean) { if (this.carried) return; const s = this.slots[i], c = s.get(); if (!c) return; const got = this.take(s, all ? c.count : 1); if (got) this.throw(got); }
  /** QUICK_CRAFT: провёл взятым по слотам — разложить поровну (one — по одной; clone — творческий, колесико: в каждый по полной стопке) */
  canDrag(i: number, already: number, clone = false) { const h = this.carried, s = this.slots[i], c = s.get(); return !!h && this.may(s, h) && (!c || same(c, h) && c.count < max(h)) && (clone || h.count > already); }
  drag(list: number[], one: boolean, clone = false) {
    const h = this.carried; if (!h || !list.length) return; if (list.length === 1) { if (!clone) this.click(list[0], one); return; }
    const each = clone ? max(h) : one ? 1 : Math.floor(h.count / list.length); let left = h.count;
    for (const i of list) { const s = this.slots[i], c = s.get(); if (!this.may(s, h) || c && !same(c, h) || !clone && h.count < list.length) continue;
      const have = c?.count ?? 0, to = Math.min(each + have, this.cap(s, h)); if (to <= have) continue; left -= to - have; s.set({ ...h, count: to }); }
    this.carried = n(h, left);
  }
  /** PICKUP_ALL (двойной щелчок): собрать такие же до полной стопки — сначала неполные */
  all() {
    let h = this.carried; if (!h) return;
    for (const pass of [0, 1]) for (const s of this.slots) { const c = s.get(); if (!c || s.result || !same(c, h) || h.count >= max(h) || !pass && c.count >= max(c)) continue; const got = this.take(s, c.count, max(h) - h.count); if (got) h = { ...h, count: h.count + got.count }; }
    this.carried = h;
  }
  /** закрыли окно: взятое и сетка крафта — обратно в инвентарь, не влезло — на землю (clearContainer) */
  close(grid: M[] = []) { for (const it of [this.carried, ...grid]) if (it) { const l = this.inv.add(it); if (l) this.drop(l); } this.carried = null; grid.fill(null); }
}

/** щелчок по предмету во вкладке творческого окна (CreativeModeInventoryScreen.slotClicked): пустой рукой — взять один, тот же — ещё один (правой — на один меньше), другой или пустая клетка — убрать взятое */
export function creativePick(h: M, it: M, right = false, all = false): M {
  if (h && it && same(h, it)) return right ? n(h, h.count - 1) : { ...h, count: all ? max(h) : Math.min(max(h), h.count + 1) };
  if (it && !h) return { ...it, count: all ? max(it) : 1 }; return right && h ? n(h, h.count - 1) : null;
}

/** сетка крафта w × w (2 — в инвентаре, 3 — верстак) и результат: взял — из каждой клетки по предмету, остатки (ведро…) — на место (ResultSlot.onTake) */
export function craftSlots(inv: Inv, w: number, grid: M[], drop: (it: It) => void): Slot[] {
  let key = '', res: ReturnType<typeof craft> = null;
  const at = (i: number) => i % w + Math.floor(i / w) * 3; // клетка сетки → клетка 3×3
  const now = () => { const k = JSON.stringify(grid); if (k !== key) { key = k; const g: M[] = Array(9).fill(null); grid.forEach((it, i) => g[at(i)] = it); res = craft(g); } return res && Menu.allowed(res.i) ? res : null; };
  return [{ result: true, get: () => (now()?.result as It) ?? null, set: () => { }, take: () => {
    const res = now(), rest = res?.rest ?? []; if (res) Menu.crafted(res.result as It, [...grid], res.i);
    for (let i = 0; i < grid.length; i++) { const c = grid[i], back = rest[at(i)] as M; if (c) grid[i] = n(c, c.count - 1);
      if (!back) continue; const g = grid[i]; if (!g) grid[i] = back; else if (same(g, back)) grid[i] = { ...g, count: g.count + back.count }; else { const l = inv.add(back); if (l) drop(l); } }
  } }, ...grid.map((_, i): Slot => ({ get: () => grid[i], set: v => { grid[i] = v; } }))];
}
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const std = (inv: Inv) => [...range(9, 36), ...range(0, 9)].map(i => invSlot(inv, i)); // addStandardInventorySlots: 27, потом хотбар
/** InventoryMenu: 0 — результат, 1…4 — сетка, 5…8 — броня сверху вниз, 9…35 — инвентарь, 36…44 — хотбар, 45 — вторая рука */
export const ownMenu = (inv: Inv, grid: M[], drop: (it: It) => void) => { const m: Menu = new Menu(inv, [...craftSlots(inv, 2, grid, drop), ...[39, 38, 37, 36].map(i => invSlot(inv, i)), ...std(inv), invSlot(inv, OFFHAND)], (i, it) => {
  if (i === 0) return [[9, 45, true]]; if (i < 9) return [[9, 45]];
  const e = equipSlot(it.id); if (e >= 36 && e < 40 && !inv.items[e]) return [[5 + 39 - e, 6 + 39 - e]]; if (e === OFFHAND && !inv.items[OFFHAND]) return [[45, 46]];
  return i < 36 ? [[36, 45]] : i < 45 ? [[9, 36]] : [[9, 45]]; }, drop); return m; };
/** CraftingMenu: 0 — результат, 1…9 — сетка, 10…36 — инвентарь, 37…45 — хотбар */
export const tableMenu = (inv: Inv, grid: M[], drop: (it: It) => void) => new Menu(inv, [...craftSlots(inv, 3, grid, drop), ...std(inv)], i =>
  i === 0 ? [[10, 46, true]] : i < 10 ? [[10, 46]] : [[1, 10], i < 37 ? [37, 46] : [10, 37]], drop);
/** окно контейнера: size своих слотов, потом инвентарь и хотбар; в контейнер — into (по умолчанию — все его слоты), из него — с конца хотбара */
export const boxMenu = (inv: Inv, own: Slot[], into: ((it: It) => Route) | null, drop: (it: It) => void) => { const s = own.length; return new Menu(inv, [...own, ...std(inv)], (i, it) =>
  i < s ? [[s, s + 36, true]] : [...(into ? into(it) : [[0, s]] as Route), ...(into && !into(it).length ? [i < s + 27 ? [s + 27, s + 36] : [s, s + 27]] as Route : [])], drop); };
