// ─── ОКНО КОНТЕЙНЕРА (Э6, шаг 4) ─────────────────────────────────────────
// Нажал на сундук, бочку, шалкер, воронку, раздатчик или выбрасыватель («Нажать», ПКМ в «Прогулке») — окно как в игре:
// текстуры игры (container/generic_54, hopper, dispenser, shulker_box), слоты на тех же местах (ChestMenu, HopperMenu, DispenserMenu).
// Вместо инвентаря игрока внизу — все предметы творческого (с поиском) и хотбар: как в творческом, предмет берётся полной стопкой.
// Тап по предмету — взять стопку; тап по слоту — положить / взять / добавить / поменять; долгое нажатие (ПКМ) по слоту — положить один
// или взять половину; долгое нажатие по предмету снизу — сразу полную стопку в первый свободный слот; взятое снизу — выбросить.
// Каждое изменение — шаг истории (отмена), ядро тут же сообщает компараторам и будит воронки.
import * as mc from '../../core/assets/mc.ts';
import { st } from '../state.ts';
import { $ } from '../text.ts';
import { setIcon } from '../../render/icons.ts';
import { gfx } from '../../render/scene.ts';
import { G, countHtml } from './hotbar.ts';
import { bindSlots, drawSlots, slotHtml as mSlot, L } from './slots.ts';
import { fromName, give, nameOf, own, pinv, spend, toBar } from '../inv.ts';
import { boxMenu, type Menu, type Route, type Slot as MSlot } from '../../core/player/inventory.ts';
import { ui } from '../../editor/tools.ts';
import { beEdit, world, hasCart, sendCartOpen, cartGone, sendWatch, furnaceHooks } from '../../editor/edit.ts';
import { getBe, beListeners, cellListeners, setBe, type BlockData } from '../../core/world/bes.ts';
import { CHESTS, chestPartner, maxStack, slotsOf, type Container, type Stack } from '../../core/world/containers.ts';
import { BOOKS, BREW, COOK, FUEL, SONGS } from '../../core/world/gen/items.ts';
import { craft } from '../../core/world/crafting.ts';

export const cont = $('cont'), cbox = $('contBox');
type Kind = { tex: string, w: number, h: number, slots: [number, number][], inv: number, rows?: number, furnace?: string, crafter?: boolean,
  /** варочная стойка; field — предмет лежит не в Items, а в этом поле (пластинка, книга); cap — сколько в слоте; accept — что можно положить */
  brew?: boolean, field?: 'RecordItem' | 'Book', cap?: number, accept?: (id: string) => boolean, lectern?: boolean, books?: boolean };
type Item = { id: string, count: number, components?: unknown };
// где слоты в окне игры: сундук и бочка — 9×N от (8,18), инвентарь ниже на 13 (ChestMenu: (rows-4)*18 + 103);
// воронка — 5 в ряд от (44,20), инвентарь на 51; раздатчик — 3×3 от (62,17), инвентарь на 84; шалкер — как сундук на 3 ряда
const grid = (x: number, y: number, cols: number, n: number) => Array.from({ length: n }, (_, i) => [x + i % cols * 18, y + Math.floor(i / cols) * 18] as [number, number]);
function kindOf(name: string, size: number): Kind | null {
  if (name === 'hopper') return { tex: 'container/hopper', w: 176, h: 133, slots: grid(44, 20, 5, 5), inv: 51 };
  // крафтер (CrafterMenu): сетка 3×3 от (26,17), результат — (134,35)
  if (name === 'crafter') return { tex: 'container/crafter', w: 176, h: 166, slots: grid(26, 17, 3, 9), inv: 84, crafter: true };
  // печи (FurnaceMenu): сырьё (56,17), топливо (56,53), результат (116,35)
  if (/^(furnace|blast_furnace|smoker)$/.test(name)) return { tex: 'container/' + name, w: 176, h: 166, slots: [[56, 17], [56, 53], [116, 35]], inv: 84, furnace: name };
  if (name === 'dispenser' || name === 'dropper') return { tex: 'container/dispenser', w: 176, h: 166, slots: grid(62, 17, 3, 9), inv: 84 };
  if (/shulker_box$/.test(name)) return { tex: 'container/shulker_box', w: 176, h: 166, slots: grid(8, 18, 9, 27), inv: 84 };
  // варочная стойка (BrewingStandMenu): бутылки (56,51) (79,58) (102,51), ингредиент (79,17), топливо (17,17)
  if (name === 'brewing_stand') return { tex: 'container/brewing_stand', w: 176, h: 166, slots: [[56, 51], [79, 58], [102, 51], [79, 17], [17, 17]], inv: 84, brew: true };
  // у проигрывателя, кафедры и полок окна в игре нет (кладут рукой) — тут ряд слотов, как у сундука на 1 ряд
  const row = (n: number, more: Partial<Kind> = {}): Kind => ({ tex: 'container/generic_54', w: 176, h: 132, slots: grid(8, 18, 9, n), inv: 49, rows: 1, ...more });
  const id = (x: string) => x.replace(/^minecraft:/, '');
  if (name === 'jukebox') return row(1, { field: 'RecordItem', cap: 1, accept: x => !!SONGS[id(x)] });
  if (name === 'lectern') return row(1, { field: 'Book', cap: 1, accept: x => /^(writable|written)_book$/.test(id(x)), lectern: true });
  if (name === 'chiseled_bookshelf') return row(6, { cap: 1, accept: x => BOOKS.includes(id(x)), books: true });
  if (/_shelf$/.test(name) && name !== 'shelf_mushroom') return row(3);
  if (CHESTS.test(name) || name === 'barrel') { const rows = size / 9; return { tex: 'container/generic_54', w: 176, h: 114 + rows * 18, slots: grid(8, 18, 9, size), inv: rows * 18 + 31, rows }; }
  return null;
}
type Part = { k: string, size: number };
let open: { k: string, parts: Part[], kind: Kind, title: string } | null = null, carried: Item | null = null, S = 2, pos = 0, list: string[] = [];
const isOpen = () => !!open;

/** клетка с контейнером, у которого есть окно (печи, стойка, автокрафтер — шаг 5) */
export function hasWindow(k: string) { if (k.startsWith('cart:')) return hasCart(+k.slice(5)); const s = world.get(k); return !!s && !!kindOf(mc.parse(s).name, 27); }
/** части: двойной сундук — правая половина первой (CompoundContainer, как ChestBlock.combine) */
function partsOf(k: string): Part[] {
  if (k.startsWith('cart:')) return open?.k === k ? open.parts : [];
  const s = world.get(k)!, n = mc.parse(s).name, me = { k, size: slotsOf(s) };
  if (CHESTS.test(n)) { const d = chestPartner(s); if (d) { const [x, y, z] = k.split(',').map(Number), ok = `${x + d[0]},${y},${z + d[1]}`, os = world.get(ok);
    if (os) { const a = mc.parse(s).props, b = mc.parse(os); if (b.name === n && b.props.type !== 'single' && b.props.type !== a.type && b.props.facing === a.facing) { const o = { k: ok, size: 27 }; return a.type === 'right' ? [me, o] : [o, me]; } } } }
  return [me];
}
const title = (n: string, double: boolean) => double ? mc.NAMES['container.chestDouble'] || 'Large Chest' : mc.NAMES['container.' + ({ chest: 'chest', trapped_chest: 'chest', copper_chest: 'copper_chest', barrel: 'barrel', hopper: 'hopper', dispenser: 'dispenser', dropper: 'dropper', furnace: 'furnace', blast_furnace: 'blast_furnace', smoker: 'smoker', crafter: 'crafter', brewing_stand: 'brewing' } as Record<string, string>)[n]] || mc.nameOf(n);

export function openContainer(k: string) {
  const s = world.get(k); if (!s) return false;
  const n = mc.parse(s).name, parts = partsOf(k), size = parts.reduce((a, p) => a + p.size, 0), kind = kindOf(n, size); if (!kind) return false;
  if (!mc.PALETTE.length) return false;
  open = { k, parts, kind, title: title(n, parts.length > 1) }; carried = null; pos = 0;
  document.exitPointerLock?.();
  cont.hidden = false; build(); return true;
}
/** окно вагонетки с сундуком (27 слотов, как сундук) или с воронкой (5) — AbstractMinecartContainer.interact: открывается всегда, и присев тоже.
 *  Предметы живут в ядре: просим прислать, правки — шагами истории с ключом «b:cart:<номер>» */
export function openCart(id: number, type: string) {
  const size = type === 'hopper_minecart' ? 5 : 27, kind = kindOf(type === 'hopper_minecart' ? 'hopper' : 'chest', size); if (!kind || !mc.PALETTE.length) return false;
  const k = 'cart:' + id; open = { k, parts: [{ k, size }], kind, title: mc.nameOf(type) }; carried = null; pos = 0; sendCartOpen(id);
  document.exitPointerLock?.(); cont.hidden = false; build(); return true;
}
cartGone.add(id => { if (open?.k === 'cart:' + id) closeContainer(); });
/** ПКМ рукой из «Прогулки», как в игре (без окна): пластинка в проигрыватель / достать; книга на кафедру; резная полка и полка — слот по точке нажатия.
 *  true — нажатие съедено. Полка под сигналом (обмен всего хотбара) — пока окном/не делаем. */
export function handUse(h: { key: string, pos: { x: number, y: number, z: number }, hp: { x: number, y: number, z: number }, hf: string }, sneak: boolean): boolean {
  const s = world.get(h.key); if (!s || sneak) return false;
  const { name, props } = mc.parse(s), held = st.cur ? fromName(st.cur) : null, one = (i: Item) => ({ ...i, count: 1 });
  const field = (f: 'RecordItem' | 'Book', it: Item | null) => { const was = getBe(h.key) as Record<string, unknown> | undefined, { [f]: _, Page: __, ...rest } = was || {};
    const now = it ? { ...rest, [f]: one(it), ...(f === 'Book' ? { Page: 0 } : {}) } : Object.keys(rest).length ? rest : null;
    beEdit(h.key, (was ?? null) as BlockData | null, now as BlockData | null); setBe(h.key, now as BlockData | null); };
  const inHand = (it: Item) => { if (own.survival) return give({ ...it, count: it.count ?? 1 }); st.hotbar[st.slot] = nameOf(it); st.cur = st.hotbar[st.slot]; ui(); }; // достал — в руку (творческий: рука не пустеет)
  if (name === 'jukebox') {
    if (props.has_record === 'true') { const r = (getBe(h.key) as Record<string, Item> | undefined)?.RecordItem; field('RecordItem', null); if (r) inHand(r); return true; }
    if (held && SONGS[held.id.replace(/^minecraft:/, '')]) { field('RecordItem', held); spend(); return true; }
    return false;
  }
  if (name === 'lectern') { if (props.has_book !== 'true' && held && /^(writable|written)_book$/.test(held.id.replace(/^minecraft:/, ''))) { field('Book', held); spend(); return true; } return false; }
  const bs = name === 'chiseled_bookshelf', sh = /_shelf$/.test(name) && name !== 'shelf_mushroom';
  if (!bs && !sh) return false;
  if (h.hf !== props.facing) return false; // SelectableSlotContainer: только с лицевой стороны
  if (sh && props.powered === 'true') { // ShelfBlock.swapHotbar: цепочка до 3 полок (side_chain), слоты цепочки ↔ правые клетки хотбара
    const [x, y, z] = h.key.split(',').map(Number), f = props.facing, L = ({ north: [1, 0], east: [0, 1], south: [-1, 0], west: [0, -1] } as Record<string, number[]>)[f];
    const part = (i: number, d: number) => { const k = `${x + L[0] * i * d},${y},${z + L[1] * i * d}`, q = world.get(k), m = q && mc.parse(q); return m && m.name === name && m.props.facing === f && m.props.powered === 'true' ? { k, part: m.props.side_chain } : null; };
    const chain = [h.key]; // левые (по часовой от лица) — в начало, правые — в конец; конец цепочки — не «центр»
    for (const [d, end] of [[1, 'left'], [-1, 'right']] as const) for (let i = 1; i < 3; i++) { const n = part(i, d); if (!n) break; if (n.part === 'center' || n.part === end) (d > 0 ? chain.unshift(n.k) : chain.push(n.k)); if (n.part !== 'center') break; }
    let any = false;
    chain.forEach((k, idx) => { const was = getBe(k) as Container | undefined, its = ((was?.Items || []) as Stack[]).filter(i => i.count > 0); let list = its.slice();
      for (let slot = 0; slot < 3; slot++) { const hs = 9 - (chain.length - idx) * 3 + slot; if (hs < 0 || hs > 8) continue;
        const put = own.survival ? pinv.items[hs] : st.hotbar[hs] ? fromName(st.hotbar[hs]) : null, cur = list.find(i => i.Slot === slot); if (!put && !cur) continue;
        list = list.filter(i => i.Slot !== slot); if (put) list.push({ Slot: slot, id: put.id, count: own.survival ? put.count : 1, ...(put.components !== undefined ? { components: put.components } : {}) });
        if (own.survival) pinv.items[hs] = cur ? { id: cur.id, count: cur.count, ...(cur.components !== undefined ? { components: cur.components } : {}) } : null;
        st.hotbar[hs] = cur ? nameOf(cur as unknown as Item) : ''; any = true; }
      list.sort((a, b) => a.Slot - b.Slot); const now = list.length ? { ...(was || {}), Items: list } : null;
      beEdit(k, (was ?? null) as BlockData | null, now as BlockData | null); setBe(k, now as BlockData | null); });
    if (own.survival) toBar(); st.cur = st.hotbar[st.slot]; if (any) ui(); return true;
  }
  const rx = h.hp.x - (h.pos.x - .5), ry = h.hp.y - (h.pos.y - .5), rz = h.hp.z - (h.pos.z - .5), cols = bs ? 3 : 3, rows = bs ? 2 : 1;
  const x = ({ north: 1 - rx, south: rx, west: rz, east: 1 - rz } as Record<string, number>)[h.hf];
  const sec = (v: number, n: number) => Math.min(Math.max(Math.floor(v * 16 / (16 / n)), 0), n - 1);
  const slot = sec(x, cols) + sec(1 - ry, rows) * cols;
  const was = getBe(h.key) as Container | undefined, its = (was?.Items || []) as Stack[], cur = its.find(i => i.Slot === slot && i.count > 0);
  const write = (list: Stack[]) => { list.sort((a, b) => a.Slot - b.Slot); const now = list.length || bs ? { ...(was || {}), Items: list, ...(bs ? { last_interacted_slot: slot } : {}) } : null;
    beEdit(h.key, (was ?? null) as BlockData | null, now as BlockData | null); setBe(h.key, now as BlockData | null); };
  const rest = its.filter(i => i.Slot !== slot);
  const stack = (i: Item): Stack => ({ Slot: slot, id: i.id, count: 1, ...(i.components !== undefined ? { components: i.components } : {}) });
  if (bs) { // книга в пустой слот; иначе (занят / не книга) — пустой рукой достать
    if (!cur && held && BOOKS.includes(held.id.replace(/^minecraft:/, ''))) { write([...rest, stack(held)]); spend(); return true; }
    if (cur) { write(rest); inHand(cur as unknown as Item); return true; }
    return true;
  }
  // полка (swapSingleItem): рука ↔ слот; пустая рука — забрать, пустой слот — положить
  if (!held && !cur) return false;
  if (own.survival) { const h = pinv.items[st.slot]; write(h ? [...rest, { Slot: slot, ...h }] : rest); pinv.items[st.slot] = cur ? { id: cur.id, count: cur.count, ...(cur.components !== undefined ? { components: cur.components } : {}) } : null; toBar(); return true; } // стопка целиком
  write(held ? [...rest, stack(held)] : rest); if (cur) inHand(cur as unknown as Item); return true;
}
export function closeContainer() { if (!open) return; if (menu) { menu.close(); menu = null; toBar(); drawSlots(cbox, null, S); } if (open.kind.furnace) sendWatch(null); open = null; carried = null; cont.hidden = true; $('contDrag').hidden = true; ui(); }

// ─── содержимое ───────────────────────────────────────────────────────
const items = (p: Part) => ((getBe(p.k) as Container | undefined)?.Items || []) as Stack[];
const at = (slot: number): [Part, number] => { const a = open!.parts[0]; return slot >= a.size ? [open!.parts[1], slot - a.size] : [a, slot]; };
function get(slot: number): Item | null {
  const f = open!.kind.field; if (f) { const it = (getBe(open!.parts[0].k) as Record<string, Item> | undefined)?.[f]; return it && (it.count ?? 1) > 0 ? { ...it, count: it.count ?? 1 } : null; }
  const [p, s] = at(slot), it = items(p).find(i => i.Slot === s); return it && it.count > 0 ? it : null;
}
function set(slot: number, it: Item | null) {
  const cap = open!.kind.cap; if (it && cap && it.count > cap) it = { ...it, count: cap };
  const f = open!.kind.field; if (f) { // пластинка, книга: своё поле (кафедра — с первой страницы); проигрыватель заиграет, кафедра покажет книгу — ядро
    const k = open!.parts[0].k, was = getBe(k) as Record<string, unknown> | undefined, { [f]: _, ...rest } = was || {};
    if (f === 'Book') { delete rest.Page; if (it) rest.Page = 0; }
    const now = it ? { ...rest, [f]: { id: it.id, count: it.count, ...(it.components !== undefined ? { components: it.components } : {}) } } : Object.keys(rest).length ? rest : null;
    beEdit(k, (was ?? null) as BlockData | null, now as BlockData | null); setBe(k, now as BlockData | null); return; }
  const [p, s] = at(slot), was = getBe(p.k) as Container | undefined, rest = items(p).filter(i => i.Slot !== s && i.count > 0);
  if (it && it.count > 0) rest.push({ Slot: s, id: it.id, count: it.count, ...(it.components !== undefined ? { components: it.components } : {}) });
  rest.sort((a, b) => a.Slot - b.Slot);
  const now = rest.length || open!.kind.books ? { ...(was || {}), Items: rest, ...(open!.kind.books ? { last_interacted_slot: s } : {}) } : null; // резная полка: последний слот — для компаратора
  beEdit(p.k, (was ?? null) as BlockData | null, now as BlockData | null); setBe(p.k, now as BlockData | null); // сразу и у себя — следующий тап видит новое (ядро ответит тем же)
}
const same = (a: Item, b: Item) => a.id === b.id && JSON.stringify(a.components ?? null) === JSON.stringify(b.components ?? null);
const max = (it: Item) => Math.min(open?.kind.cap ?? 99, maxStack(it.id));

/** крафтер: отключённые слоты (disabled_slots в данных) — туда ничего не кладётся; тап пустой рукой по пустому — включить/отключить */
const disabledOf = () => ((getBe(open!.parts[0].k) as { disabled_slots?: number[] } | undefined)?.disabled_slots) || [];
function toggle(slot: number) {
  const p = open!.parts[0], was = getBe(p.k) as (Container & { disabled_slots?: number[] }) | undefined, dis = disabledOf();
  const nd = dis.includes(slot) ? dis.filter(i => i !== slot) : [...dis, slot].sort((a, b) => a - b), now = { ...(was || {}), disabled_slots: nd };
  beEdit(p.k, (was ?? null) as BlockData | null, now as unknown as BlockData); setBe(p.k, now as unknown as BlockData);
}
/** печь (FurnaceMenu): в результат не положить; в топливо — только топливо или пустое ведро */
const fuelOf = (it: Item) => !!FUEL[open!.kind.furnace!]?.[it.id.replace(/^minecraft:/, '')];
function mayPlace(slot: number, it: Item) {
  const kd = open!.kind, id = it.id.replace(/^minecraft:/, '');
  if (kd.brew) return slot === 4 ? !!BREW.fuel[id] : slot === 3 ? BREW.reagents.includes(id) : BREW.inputs.includes(id) && !get(slot); // BrewingStandBlockEntity.canPlaceItem
  if (kd.accept) return kd.accept(it.id) && !get(slot);
  if (kd.crafter) return !disabledOf().includes(slot); if (kd.tex === 'container/shulker_box') return !/(^|_)shulker_box$/.test(id); // шалкер в шалкер нельзя (ShulkerBoxSlot, canFitInsideContainerItems)
  const f = kd.furnace; if (!f) return true; if (slot === 2) return false; return slot !== 1 || fuelOf(it) || id === 'bucket'; } // сырьё: рукой ляжет любое, как в игре (обычный Slot; решено пользователем 2026-12-22)
/** сколько влезет в слот: бутылки в стойке и ведро в топливе печи — по одному (PotionSlot, FurnaceFuelSlot.getMaxStackSize) */
const maxIn = (slot: number, it: Item) => open!.kind.brew && slot < 3 || open!.kind.furnace && slot === 1 && it.id === 'minecraft:bucket' ? 1 : max(it);
/** тап по слоту контейнера (левая кнопка в игре) */
function click(slot: number) {
  const cur = get(slot);
  if (!carried && !cur && open!.kind.crafter) return toggle(slot);
  if (!carried) { if (cur) { carried = { ...cur }; set(slot, null); } return; }
  if (!mayPlace(slot, carried)) { if (cur && same(cur, carried) && carried.count + cur.count <= max(cur)) { carried = { ...carried, count: carried.count + cur.count }; set(slot, null); } return; } // из результата — к взятому
  if (!cur) { const n = Math.min(carried.count, maxIn(slot, carried)); set(slot, { ...carried, count: n }); carried = carried.count - n > 0 ? { ...carried, count: carried.count - n } : null; return; }
  if (same(cur, carried)) { const n = Math.min(maxIn(slot, cur) - cur.count, carried.count); if (n > 0) { set(slot, { ...cur, count: cur.count + n }); carried = carried.count - n > 0 ? { ...carried, count: carried.count - n } : null; } return; }
  if (carried.count > maxIn(slot, carried)) return; set(slot, carried); carried = { ...cur };
}
/** долгое нажатие / правая кнопка: со взятым — положить один, без — взять половину */
function click2(slot: number) {
  const cur = get(slot);
  if (!carried) { if (cur) { const h = Math.ceil(cur.count / 2); carried = { ...cur, count: h }; set(slot, cur.count - h ? { ...cur, count: cur.count - h } : null); } return; }
  if (!mayPlace(slot, carried)) return;
  if (!cur) set(slot, { ...carried, count: 1 }); else if (same(cur, carried) && cur.count < maxIn(slot, cur)) set(slot, { ...cur, count: cur.count + 1 }); else return;
  carried = carried.count > 1 ? { ...carried, count: carried.count - 1 } : null;
}
/** долгое нажатие по предмету снизу (Shift+клик): полная стопка — в первый слот, куда влезает */
function quick(n: string) {
  const it = fromName(n), size = open!.parts.reduce((a, p) => a + p.size, 0), f = open!.kind.furnace, dis = open!.kind.crafter ? disabledOf() : [];
  if (f) { const s = COOK[f]?.[mc.baseOf(n)] ? 0 : fuelOf(it) ? 1 : -1; if (s < 0) return; // печь, как Shift+клик (AbstractFurnaceMenu.quickMoveStack):
    const c = get(s); // что плавится — в сырьё, топливо — в топливо, остальное не кладётся (рукой в сырьё можно любое — mayPlace)
    if (!c) return set(s, it); if (same(c, it) && c.count < max(c)) return set(s, { ...c, count: max(c) }); return; }
  for (let s = 0; s < size; s++) { const c = get(s); if (c && same(c, it) && c.count < max(c) && (!open!.kind.brew || s > 2)) return set(s, { ...c, count: max(c) }); }
  for (let s = 0; s < size; s++) if (!get(s) && !dis.includes(s) && mayPlace(s, it)) return set(s, { ...it, count: Math.min(it.count, maxIn(s, it)) });
}

// ─── окно ─────────────────────────────────────────────────────────────
const rowsP = () => Math.max(0, Math.ceil(list.length / 9) - 3);
/** все предметы, как вкладка поиска в творческом: по вкладкам, с вариантами (зелья, пластинки…), потом остальные */
let ALL: string[] = []; const allItems = () => ALL.length ? ALL : (ALL = [...new Set([...mc.TABS.flatMap(t => mc.tabItems(t)), ...mc.PALETTE])]);
function filter() { const q = ($<HTMLInputElement>('cq')?.value || '').trim().toLowerCase(); list = allItems().filter(n => !q || n.includes(q.replace(/ /g, '_')) || mc.nameOf(n).toLowerCase().includes(q)); pos = Math.min(pos, rowsP()); }
function layout() {
  const kd = open!.kind; S = Math.min((innerWidth - 12) / kd.w, (innerHeight - 24) / kd.h); if (gfx.gui) S = Math.min(gfx.gui, Math.max(1, Math.floor(S)));
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px';
  cbox.style.transform = `scale(${S})`; cbox.style.width = kd.w + 'px'; cbox.style.height = kd.h + 'px';
  cbox.style.left = dp((innerWidth - kd.w * S) / 2); cbox.style.top = dp((innerHeight - kd.h * S) / 2);
}
const slotHtml = (attr: string, x: number, y: number) => `<div class="sl" ${attr} style="left:${x}px;top:${y}px"><img alt=""><b></b></div>`;
/** в выживании — слоты контейнера и свой инвентарь (ChestMenu, AbstractFurnaceMenu, BrewingStandMenu…: куда уходит по Shift) */
let menu: Menu | null = null;
function survivalMenu() {
  const kd = open!.kind, size = kd.slots.length, f = kd.furnace, one = (i: number): MSlot => ({ get: () => get(i), set: v => set(i, v), place: it => mayPlace(i, it), max: it => maxIn(i, it) });
  const into = (it: Item): Route => f ? COOK[f]?.[it.id.replace(/^minecraft:/, '')] ? [[0, 1]] : fuelOf(it) ? [[1, 2]] : [] : kd.brew ? (r => r.length ? r : [])(([[4, 5], [3, 4], [0, 3]] as Route).filter(([a]) => mayPlace(a, it) || a === 0 && [1, 2].some(j => mayPlace(j, it)))) : [[0, size]];
  return boxMenu(pinv, kd.slots.map((_, i) => one(i)), f || kd.brew ? into : null, it => own.drop(it));
}
bindSlots(cont, { menu: () => menu, S: () => S, changed: () => { toBar(); fill(); }, close: () => closeContainer(), poke: i => !!open?.kind.crafter && i < 9 && (toggle(i), true) });
function build() {
  const kd = open!.kind, tex = G(kd.tex);
  // сундук: верх (заголовок и N рядов) и низ (инвентарь, 96 px) — из одной текстуры 6 рядов, как ContainerScreen
  const bg = kd.rows ? `<div class="cbg" style="height:${kd.rows * 18 + 17}px;background-image:url('${tex}')"></div><div class="cbg" style="top:${kd.rows * 18 + 17}px;height:96px;background-image:url('${tex}');background-position:0 -126px"></div>`
    : `<div class="cbg" style="height:${kd.h}px;background-image:url('${tex}')"></div>`;
  const y = kd.inv;
  menu = own.survival ? survivalMenu() : null; const n0 = kd.slots.length;
  cbox.innerHTML = bg.replaceAll('class="cbg"', 'class="cbg win"') + `<div class="ct" style="left:8px;top:6px"></div>` + (menu ? `<div class="ct" style="left:8px;top:${y - 11}px">${L('container.inventory', 'Inventory')}</div>` + kd.slots.map(([sx, sy], i) => mSlot(i, sx, sy)).join('') +
      Array.from({ length: 36 }, (_, i) => mSlot(n0 + i, 8 + i % 9 * 18, i < 27 ? y + Math.floor(i / 9) * 18 : y + 58)).join('') :
    `<input id="cq" autocomplete="off" spellcheck="false" style="left:8px;top:${y - 11}px">` +
    kd.slots.map(([sx, sy], i) => slotHtml(`data-c="${i}"`, sx, sy)).join('') +
    Array.from({ length: 27 }, (_, i) => slotHtml(`data-p="${i}"`, 8 + i % 9 * 18, y + Math.floor(i / 9) * 18)).join('') +
    Array.from({ length: 9 }, (_, i) => slotHtml(`data-h="${i}"`, 8 + i * 18, y + 58)).join(''));
  (cbox.querySelector('.ct') as HTMLElement).textContent = open!.title;
  if (kd.crafter) cbox.insertAdjacentHTML('beforeend', kd.slots.map(([sx, sy], i) => `<img class="px cdis" data-d="${i}" style="left:${sx - 1}px;top:${sy - 1}px;width:18px;height:18px" src="${G('sprites/container/crafter/disabled_slot')}" alt="">`).join('')
    + `<div class="sl" id="cres" style="left:134px;top:35px"><img alt=""><b></b></div>`); // что получится — как в игре справа
  if (kd.rows === 1 && kd.slots.length < 9) cbox.insertAdjacentHTML('beforeend', [0].map(() => `<div class="cbg" style="left:${7 + kd.slots.length * 18}px;top:17px;width:${(9 - kd.slots.length) * 18}px;height:18px;background-image:url('${tex}');background-size:4608px 4608px;background-position:-2700px -180px"></div>`).join('')); // лишние слоты ряда — закрыть
  if (kd.lectern) cbox.insertAdjacentHTML('beforeend', `<div class="ct cpg" data-pg="-1" style="left:40px;top:22px">◀</div><div class="ct" id="cpage" style="left:56px;top:22px"></div><div class="ct cpg" data-pg="1" style="left:150px;top:22px">▶</div>`); // страница книги (кафедра)
  if (kd.furnace) { cbox.insertAdjacentHTML('beforeend', `<div id="cfire" style="position:absolute;left:56px;top:36px;width:14px;height:0;overflow:hidden"><img class="px" style="position:absolute;left:0;bottom:0;width:14px;height:14px" src="${G(`sprites/container/${kd.furnace}/lit_progress`)}" alt=""></div>`
    + `<div id="cburn" style="position:absolute;left:79px;top:34px;width:0;height:16px;overflow:hidden"><img class="px" style="position:absolute;left:0;top:0;width:24px;height:16px" src="${G(`sprites/container/${kd.furnace}/burn_progress`)}" alt=""></div>`); fst = null; sendWatch(open!.k); } // горит — огонёк (как идёт готовка — позже)
  if (menu) { layout(); return fill(); }
  const q = $<HTMLInputElement>('cq'); q.placeholder = mc.NAMES['itemGroup.search'] || 'Search'; q.oninput = () => { pos = 0; filter(); fill(); }; q.onkeydown = e => { if (e.key === 'Enter') q.blur(); };
  filter(); layout(); fill();
}
/** огонёк и стрелка печи (AbstractFurnaceScreen): огонь — снизу вверх ⌈осталось / всего × 13⌉ + 1 из 14 (всего 0 — как 200), стрелка — ⌈готовится / всего × 24⌉ */
let fst: number[] | null = null;
function furnaceShow() {
  const fire = $('cfire'), burn = $('cburn'); if (!fire || !burn) return;
  const [lit, litT, cook, cookT] = fst ?? [0, 0, 0, 0], lp = Math.min(1, Math.max(0, lit / (litT || 200))), h = lit > 0 ? Math.ceil(lp * 13) + 1 : 0;
  fire.style.top = 36 + 14 - h + 'px'; fire.style.height = h + 'px';
  burn.style.width = (cookT && cook ? Math.ceil(Math.min(1, Math.max(0, cook / cookT)) * 24) : 0) + 'px';
}
furnaceHooks.set = (k, st) => { if (open?.k === k) { fst = st; furnaceShow(); } };
function fill() {
  if (!open) return;
  furnaceShow();
  const pg = $('cpage'); if (pg) { const [page, n] = pageOf(); pg.textContent = n ? `${page + 1} / ${n}` : ''; }
  if (open.kind.crafter) { const dis = disabledOf(); for (const el of cbox.querySelectorAll<HTMLElement>('.cdis')) el.hidden = !dis.includes(+el.dataset.d!);
    const r = craft(Array.from({ length: 9 }, (_, i) => get(i))), res = $('cres'); setIcon(res.firstChild, r ? nameOf(r.result) : ''); (res.lastChild as HTMLElement).innerHTML = r ? countHtml(r.result.count) : ''; }
  if (menu) return drawSlots(cbox, menu, S);
  for (const el of cbox.querySelectorAll<HTMLElement>('[data-c]')) { const it = get(+el.dataset.c!); setIcon(el.firstChild, it ? nameOf(it) : ''); (el.lastChild as HTMLElement).innerHTML = it ? countHtml(it.count) : ''; }
  const base = Math.floor(pos);
  for (const el of cbox.querySelectorAll<HTMLElement>('[data-p]')) setIcon(el.firstChild, list[base * 9 + +el.dataset.p!] || '');
  for (const el of cbox.querySelectorAll<HTMLElement>('[data-h]')) setIcon(el.firstChild, st.hotbar[+el.dataset.h!] || '');
  drag();
}
/** кафедра: страница и сколько страниц в книге (LecternBlockEntity: страница не дальше последней) */
function pageOf(): [number, number] {
  const d = getBe(open!.parts[0].k) as { Page?: number, Book?: { components?: Record<string, { pages?: unknown[] }> } } | undefined, c = d?.Book?.components;
  const n = (c?.['minecraft:written_book_content']?.pages ?? c?.['minecraft:writable_book_content']?.pages ?? []).length; return [Math.min(Math.max(d?.Page ?? 0, 0), Math.max(0, n - 1)), n];
}
function turn(dir: number) {
  const k = open!.parts[0].k, was = getBe(k) as Record<string, unknown> | undefined, [page, n] = pageOf(), p = Math.min(Math.max(page + dir, 0), Math.max(0, n - 1));
  if (!was?.Book || p === page) return; const now = { ...was, Page: p }; beEdit(k, was as unknown as BlockData, now as unknown as BlockData); setBe(k, now as unknown as BlockData);
}
let px = 0, py = 0;
function drag() {
  const d = $('contDrag'); if (!carried) { d.hidden = true; return; }
  setIcon(d.firstChild, nameOf(carried)); (d.lastChild as HTMLElement).innerHTML = countHtml(carried.count);
  Object.assign(d.style, { transform: `translate(-50%,-50%) scale(${S})`, left: px + 'px', top: py + 'px' }); d.hidden = false;
}
const itemAt = (el: HTMLElement) => el.dataset.p != null ? list[Math.floor(pos) * 9 + +el.dataset.p] : el.dataset.h != null ? st.hotbar[+el.dataset.h] : null;

let g: { x: number, y: number, t: HTMLElement | null, timer?: any, mode?: string, pos0: number } | null = null;
cont.addEventListener('pointerdown', e => {
  if (menu) { const pgb = (e.target as HTMLElement).closest<HTMLElement>('[data-pg]'); if (pgb) { turn(+pgb.dataset.pg!); fill(); } return; } // слоты — bindSlots
  px = e.clientX; py = e.clientY;
  if (e.target === cont) { g = { x: e.clientX, y: e.clientY, t: null, mode: 'out', pos0: pos }; return; }
  if ((e.target as HTMLElement).id === 'cq') return;
  $<HTMLInputElement>('cq')?.blur();
  const pgb = (e.target as HTMLElement).closest<HTMLElement>('[data-pg]'); if (pgb) { turn(+pgb.dataset.pg!); fill(); e.preventDefault(); return; } // кафедра: листать
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-c],[data-p],[data-h]');
  g = { x: e.clientX, y: e.clientY, t, pos0: pos };
  if (e.pointerType === 'mouse') { // мышь — как в игре: левая сразу, правая — «один / половина», Shift — полной стопкой в контейнер
    if (t?.dataset.c != null) e.button === 2 ? click2(+t.dataset.c) : click(+t.dataset.c);
    else if (t) { const n = itemAt(t); if (e.shiftKey && n) quick(n); else carried = carried ? null : n ? fromName(n) : null; }
    g.mode = 'done'; fill();
  } else if (t) g.timer = setTimeout(() => { if (!g || g.mode) return; g.mode = 'long'; navigator.vibrate?.(10);
    if (t.dataset.c != null) click2(+t.dataset.c); else { const n = itemAt(t); if (n) quick(n); } fill(); }, 350);
  cont.setPointerCapture(e.pointerId); e.preventDefault();
});
cont.addEventListener('pointermove', e => {
  if (menu) return;
  px = e.clientX; py = e.clientY; if (carried) drag();
  if (!g || g.mode === 'out' || g.mode === 'done' || g.mode === 'long') return;
  const dy = e.clientY - g.y;
  if (!g.mode && g.t?.dataset.p != null && Math.abs(dy) > 8) { clearTimeout(g.timer); g.mode = 'scroll'; g.y = e.clientY; g.pos0 = pos; }
  if (g.mode === 'scroll') { pos = Math.min(rowsP(), Math.max(0, Math.round(g.pos0 - dy / (18 * S)))); fill(); }
});
cont.addEventListener('pointerup', e => {
  if (!g) return; clearTimeout(g.timer); const G0 = g; g = null;
  if (G0.mode === 'out') { if (e.target === cont) closeContainer(); return; }
  if (G0.mode) return;
  const t = G0.t; if (!t) return;
  if (t.dataset.c != null) click(+t.dataset.c);
  else { const n = itemAt(t); carried = carried ? null : n ? fromName(n) : null; } // снизу: взять стопку / выбросить взятое
  fill();
});
cont.addEventListener('contextmenu', e => e.preventDefault());
cont.addEventListener('wheel', e => { if (menu) return; pos = Math.min(rowsP(), Math.max(0, pos + Math.sign(e.deltaY))); fill(); }, { passive: true });
addEventListener('keydown', e => { if (!isOpen() || (e.target as HTMLElement)?.id === 'cq') return; if (e.code === 'Escape' || e.code === 'KeyE') { e.preventDefault(); e.stopImmediatePropagation(); closeContainer(); } }, { capture: true });
addEventListener('resize', () => { if (open) { layout(); drag(); } });
// содержимое поменялось (воронка забрала, отмена) — окно показывает как есть; контейнер сломали — окно закрывается
beListeners.add(k => { if (open && open.parts.some(p => p.k === k)) fill(); });
cellListeners.add(() => { containerCheck(); fill(); });
export function containerCheck() { if (open && !hasWindow(open.k)) closeContainer(); else if (open) { const p = partsOf(open.k); if (p.length !== open.parts.length) closeContainer(); } }
