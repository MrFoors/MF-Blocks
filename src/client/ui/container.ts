// ─── ОКНО КОНТЕЙНЕРА (Э6, шаг 4) ─────────────────────────────────────────
// Нажал на сундук, бочку, шалкер, воронку, раздатчик или выбрасыватель («Нажать», ПКМ в «Прогулке») — окно как в игре:
// текстуры игры (container/generic_54, hopper, dispenser, shulker_box), слоты на тех же местах (ChestMenu, HopperMenu, DispenserMenu).
// Внизу — свой инвентарь игрока, как в игре, во всех режимах (client/inv.ts); щелчки по слотам — ui/slots.ts.
// Каждое изменение — шаг истории (отмена), ядро тут же сообщает компараторам и будит воронки.
import * as mc from '../../core/assets/mc.ts';
import { st } from '../state.ts';
import { $ } from '../text.ts';
import { setIcon } from '../../render/icons.ts';
import { gfx } from '../../render/scene.ts';
import { G, decor } from './hotbar.ts';
import { bookBack, bookFit, closeBook, openBook, refresh as bookDraw } from './book.ts';
import { hideTip, tipFor } from './inventory.ts';
import { bindSlots, drawSlots, slotHtml as mSlot, L } from './slots.ts';
import { fromName, give, nameOf, own, pinv, spend, toBar } from '../inv.ts';
import { boxMenu, type Menu, type Route, type Slot as MSlot } from '../../core/player/inventory.ts';
import { ui } from '../../editor/tools.ts';
import { mobView } from '../../render/mobs.ts';
import { beEdit, pique, sendNoise, sendDrop, world, hasCart, sendCartOpen, cartGone, sendWatch, sendOpen, furnaceHooks } from '../../editor/edit.ts';
import { getBe, beListeners, cellListeners, setBe, type BlockData } from '../../core/world/bes.ts';
import { CHESTS, chestPartner, maxStack, slotsOf, type Container, type Stack } from '../../core/world/containers.ts';
import { BOOKS, BREW, COOK, FUEL, SONGS } from '../../core/world/gen/items.ts';
import { craft } from '../../core/world/crafting.ts';
import type { BookType } from '../../core/player/book.ts';
import { play, sound } from '../sound.ts';
import { lidSound } from '../stateSound.ts';
import { store } from '../state.ts';
import { openLid } from '../../render/lids.ts';
import { conductorOf } from '../../core/world/block/block.ts';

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
  if (CHESTS.test(name) || name === 'barrel' || name === 'ender_chest') { const rows = size / 9; return { tex: 'container/generic_54', w: 176, h: 114 + rows * 18, slots: grid(8, 18, 9, size), inv: rows * 18 + 31, rows }; }
  return null;
}
type Part = { k: string, size: number };
/** сундук Края (PlayerEnderChestContainer): 27 слотов — свои у игрока, одни на все такие сундуки и миры, как и его инвентарь */
const ENDER = 'ender'; let ender: Stack[] = []; try { const a = JSON.parse(store.get('mfb-ender') || '[]'); if (Array.isArray(a)) ender = a.filter(i => i?.id && i.count > 0 && i.Slot >= 0 && i.Slot < 27); } catch { }
/** над клеткой — блок, что не даёт крышке открыться */
const stuck = (k: string) => { const [x, y, z] = k.split(',').map(Number); return conductorOf(world.get(`${x},${y + 1},${z}`), s => !!mc.READY.get(s)?.full); };
let open: { k: string, parts: Part[], kind: Kind, title: string } | null = null, S = 2;

/** клетка с контейнером, у которого есть окно (печи, стойка, автокрафтер — шаг 5) */
export function hasWindow(k: string) { if (k.startsWith('cart:')) return hasCart(+k.slice(5)) || !!mobView(+k.slice(5)); const s = world.get(k); return !!s && !!kindOf(mc.parse(s).name, 27); }
/** части: двойной сундук — правая половина первой (CompoundContainer, как ChestBlock.combine) */
function partsOf(k: string): Part[] {
  if (k.startsWith('cart:')) return open?.k === k ? open.parts : [];
  const s = world.get(k)!, n = mc.parse(s).name, me = { k, size: slotsOf(s) }; if (n === 'ender_chest') return [{ k: ENDER, size: 27 }];
  if (CHESTS.test(n)) { const d = chestPartner(s); if (d) { const [x, y, z] = k.split(',').map(Number), ok = `${x + d[0]},${y},${z + d[1]}`, os = world.get(ok);
    if (os) { const a = mc.parse(s).props, b = mc.parse(os); if (b.name === n && b.props.type !== 'single' && b.props.type !== a.type && b.props.facing === a.facing) { const o = { k: ok, size: 27 }; return a.type === 'right' ? [me, o] : [o, me]; } } } }
  return [me];
}
const title = (n: string, double: boolean) => double ? mc.NAMES['container.chestDouble'] || 'Large Chest' : mc.NAMES['container.' + ({ chest: 'chest', trapped_chest: 'chest', copper_chest: 'copper_chest', barrel: 'barrel', ender_chest: 'enderchest', hopper: 'hopper', dispenser: 'dispenser', dropper: 'dropper', furnace: 'furnace', blast_furnace: 'blast_furnace', smoker: 'smoker', crafter: 'crafter', brewing_stand: 'brewing' } as Record<string, string>)[n]] || mc.nameOf(n);

/** сундук, бочка, шалкер открыт или закрыт — слышно (ContainerOpenersCounter) */
const creak = (k: string, ev: 'container_open' | 'container_close') => { const s = world.get(k); if (s && /^minecraft:(\w*chest|barrel|\w*shulker_box)\b/.test(s)) sendNoise(ev, s, k.split(',').map(v => +v + .5)); };
export function openContainer(k: string) {
  const s = world.get(k); if (!s) return false;
  const n = mc.parse(s).name, parts = partsOf(k), size = parts.reduce((a, p) => a + p.size, 0), kind = kindOf(n, size); if (!kind) return false;
  if (!mc.PALETTE.length) return false; if (n === 'ender_chest' && stuck(k)) return true; // сверху блок — нажатие съедено, но не открывается
  open = { k, parts, kind, title: title(n, parts.length > 1) }; creak(k, 'container_open'); sendOpen(k);
  document.exitPointerLock?.(); mc.loadTips();
  cont.hidden = false; build(); lid(true); pique(s, true); return true;
}
/** крышка: сундук, бочка, шалкер */
const lid = (o: boolean) => { const k = open!.k, s = world.get(k); if (s) play(lidSound(mc.parse(s).name.replace('minecraft:', ''), o), k.split(',').map(Number)); for (const q of k.startsWith('cart:') ? [] : open!.parts.map(p => p.k === ENDER ? k : p.k)) if (o ? !stuck(q) : raised.has(q)) { if (o) raised.add(q); else raised.delete(q); openLid(q, o); } };
const raised = new Set<string>(); // что открыли мы
/** окно вагонетки с сундуком (27 слотов, как сундук) или с воронкой (5) — AbstractMinecartContainer.interact: открывается всегда, и присев тоже.
 *  Предметы живут в ядре: просим прислать, правки — шагами истории с ключом «b:cart:<номер>» */
export function openCart(id: number, type: string) {
  const size = type === 'hopper_minecart' ? 5 : 27, kind = kindOf(type === 'hopper_minecart' ? 'hopper' : 'chest', size); if (!kind || !mc.PALETTE.length) return false;
  const k = 'cart:' + id; open = { k, parts: [{ k, size }], kind, title: mc.nameOf(type) }; sendCartOpen(id); pique('minecraft:chest', true);
  document.exitPointerLock?.(); cont.hidden = false; build(); return true;
}
cartGone.add(id => { if (open?.k === 'cart:' + id) closeContainer(); });
/** ПКМ рукой из «Прогулки», как в игре (без окна): пластинка в проигрыватель / достать; книга на кафедру; резная полка и полка — слот по точке нажатия.
 *  true — нажатие съедено. Полка под сигналом (обмен всего хотбара) — пока окном/не делаем. */
export function handUse(h: { key: string, pos: { x: number, y: number, z: number }, hp: { x: number, y: number, z: number }, hf: string }, sneak: boolean): boolean {
  const s = world.get(h.key); if (!s || sneak) return false;
  const snd = (ev: string) => sound(ev, 1, 1, h.key.split(',').map(Number));
  const { name, props } = mc.parse(s), held = st.cur ? fromName(st.cur) : null, one = (i: Item) => ({ ...i, count: 1 });
  const field = (f: 'RecordItem' | 'Book', it: Item | null) => { const was = getBe(h.key) as Record<string, unknown> | undefined, { [f]: _, Page: __, ...rest } = was || {};
    const now = it ? { ...rest, [f]: one(it), ...(f === 'Book' ? { Page: 0 } : {}) } : Object.keys(rest).length ? rest : null;
    beEdit(h.key, (was ?? null) as BlockData | null, now as BlockData | null); setBe(h.key, now as BlockData | null); };
  const inHand = (it: Item) => { if (own.survival) return give({ ...it, count: it.count ?? 1 }); st.hotbar[st.slot] = nameOf(it); st.cur = st.hotbar[st.slot]; ui(); }; // достал — в руку (творческий: рука не пустеет)
  if (name === 'jukebox') {
    if (props.has_record === 'true') { const r = (getBe(h.key) as Record<string, Item> | undefined)?.RecordItem; field('RecordItem', null); if (r) { const [x, y, z] = h.key.split(',').map(Number), off = () => (Math.random() - .5) * .7; sendDrop([x + .5 + off(), y + 1.01, z + .5 + off()], undefined, one(r)); } return true; } // popOutTheItem: выпрыгивает сверху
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
    if (own.survival) toBar(); st.cur = st.hotbar[st.slot]; if (any) { ui(); snd('block.shelf.multi_swap'); } return true;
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
  if (own.survival) { const h = pinv.items[st.slot]; snd(cur ? h ? 'block.shelf.single_swap' : 'block.shelf.take_item' : 'block.shelf.place_item'); write(h ? [...rest, { Slot: slot, ...h }] : rest); pinv.items[st.slot] = cur ? { id: cur.id, count: cur.count, ...(cur.components !== undefined ? { components: cur.components } : {}) } : null; toBar(); return true; } // стопка целиком
  snd(cur ? held ? 'block.shelf.single_swap' : 'block.shelf.take_item' : 'block.shelf.place_item'); write(held ? [...rest, stack(held)] : rest); if (cur) inHand(cur as unknown as Item); return true;
}
/** другое окно в том же слое (торговля — trade.ts) */
export const guest = { close: () => { }, /** читать книгу с кафедры (ui/pages.ts) */ read: (_it: any, _page: number) => { } };
export function closeContainer() { if (!open) return guest.close(); creak(open.k, 'container_close'); if (!open.k.startsWith('cart:')) sendOpen(null); lid(false); closeBook(); hideTip(); if (menu) { menu.close(); menu = null; toBar(); drawSlots(cbox, null, S); } if (open.kind.furnace) sendWatch(null); open = null; cont.hidden = true; ui(); }

// ─── содержимое ───────────────────────────────────────────────────────
const items = (p: Part) => p.k === ENDER ? ender : ((getBe(p.k) as Container | undefined)?.Items || []) as Stack[];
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
  rest.sort((a, b) => a.Slot - b.Slot); if (p.k === ENDER) { ender = rest; store.set('mfb-ender', JSON.stringify(ender)); return; }
  const now = rest.length || open!.kind.books ? { ...(was || {}), Items: rest, ...(open!.kind.books ? { last_interacted_slot: s } : {}) } : null; // резная полка: последний слот — для компаратора
  beEdit(p.k, (was ?? null) as BlockData | null, now as BlockData | null); setBe(p.k, now as BlockData | null); // сразу и у себя — следующий тап видит новое (ядро ответит тем же)
}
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
// ─── окно ─────────────────────────────────────────────────────────────
function layout() {
  const kd = open!.kind; S = Math.min((innerWidth - 12) / kd.w, (innerHeight - 24) / kd.h); if (gfx.gui) S = Math.min(gfx.gui, Math.max(1, Math.floor(S)));
  let left = (innerWidth - kd.w * S) / 2; if (kd.furnace) [S, left] = bookFit(kd.w, S);
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px';
  cbox.style.transform = `scale(${S})`; cbox.style.width = kd.w + 'px'; cbox.style.height = kd.h + 'px';
  cbox.style.left = dp(left); cbox.style.top = dp((innerHeight - kd.h * S) / 2);
}
const slotHtml = (attr: string, x: number, y: number) => `<div class="sl" ${attr} style="left:${x}px;top:${y}px"><img alt=""><b></b></div>`;
/** слоты контейнера и свой инвентарь (ChestMenu, AbstractFurnaceMenu, BrewingStandMenu…: куда уходит по Shift) */
let menu: Menu | null = null;
function openMenu() {
  const kd = open!.kind, size = kd.slots.length, f = kd.furnace, one = (i: number): MSlot => ({ get: () => get(i), set: v => set(i, v), place: it => mayPlace(i, it), max: it => maxIn(i, it) });
  const into = (it: Item): Route => f ? COOK[f]?.[it.id.replace(/^minecraft:/, '')] ? [[0, 1]] : fuelOf(it) ? [[1, 2]] : [] : kd.brew ? (r => r.length ? r : [])(([[4, 5], [3, 4], [0, 3]] as Route).filter(([a]) => mayPlace(a, it) || a === 0 && [1, 2].some(j => mayPlace(j, it)))) : [[0, size]];
  return boxMenu(pinv, kd.slots.map((_, i) => one(i)), f || kd.brew ? into : null, it => own.drop(it));
}
bindSlots(cont, { menu: () => menu, S: () => S, changed: () => { toBar(); fill(); }, close: () => closeContainer(), poke: i => !!open?.kind.crafter && i < 9 && (toggle(i), true), tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, S, it) });
function build() {
  const kd = open!.kind, tex = G(kd.tex);
  // сундук: верх (заголовок и N рядов) и низ (инвентарь, 96 px) — из одной текстуры 6 рядов, как ContainerScreen
  const bg = kd.rows ? `<div class="cbg" style="height:${kd.rows * 18 + 17}px;background-image:url('${tex}')"></div><div class="cbg" style="top:${kd.rows * 18 + 17}px;height:96px;background-image:url('${tex}');background-position:0 -126px"></div>`
    : `<div class="cbg" style="height:${kd.h}px;background-image:url('${tex}')"></div>`;
  const y = kd.inv;
  menu = openMenu(); const n0 = kd.slots.length;
  cbox.innerHTML = bg.replaceAll('class="cbg"', 'class="cbg win"') + `<div class="ct" style="left:8px;top:6px"></div>` + `<div class="ct" style="left:8px;top:${y - 11}px">${L('container.inventory', 'Inventory')}</div>` + kd.slots.map(([sx, sy], i) => mSlot(i, sx, sy)).join('') +
      Array.from({ length: 36 }, (_, i) => mSlot(n0 + i, 8 + i % 9 * 18, i < 27 ? y + Math.floor(i / 9) * 18 : y + 58)).join('');
  (cbox.querySelector('.ct') as HTMLElement).textContent = open!.title;
  if (kd.crafter) cbox.insertAdjacentHTML('beforeend', kd.slots.map(([sx, sy], i) => `<img class="px cdis" data-d="${i}" style="left:${sx - 1}px;top:${sy - 1}px;width:18px;height:18px" src="${G('sprites/container/crafter/disabled_slot')}" alt="">`).join('')
    + `<div class="sl" id="cres" style="left:134px;top:35px"><img alt=""><b></b></div>`); // что получится — как в игре справа
  if (kd.rows === 1 && kd.slots.length < 9) cbox.insertAdjacentHTML('beforeend', [0].map(() => `<div class="cbg" style="left:${7 + kd.slots.length * 18}px;top:17px;width:${(9 - kd.slots.length) * 18}px;height:18px;background-image:url('${tex}');background-size:4608px 4608px;background-position:-2700px -180px"></div>`).join('')); // лишние слоты ряда — закрыть
  if (kd.lectern) cbox.insertAdjacentHTML('beforeend', `<div class="ct cpg" data-pg="-1" style="left:40px;top:22px">◀</div><div class="ct" id="cpage" style="left:56px;top:22px;cursor:pointer;text-decoration:underline"></div><div class="ct cpg" data-pg="1" style="left:150px;top:22px">▶</div>`); // страница книги (кафедра)
  if (kd.furnace) { cbox.insertAdjacentHTML('beforeend', `<div id="cfire" style="position:absolute;left:56px;top:36px;width:14px;height:0;overflow:hidden"><img class="px" style="position:absolute;left:0;bottom:0;width:14px;height:14px" src="${G(`sprites/container/${kd.furnace}/lit_progress`)}" alt=""></div>`
    + `<div id="cburn" style="position:absolute;left:79px;top:34px;width:0;height:16px;overflow:hidden"><img class="px" style="position:absolute;left:0;top:0;width:24px;height:16px" src="${G(`sprites/container/${kd.furnace}/burn_progress`)}" alt=""></div>`); fst = null; sendWatch(open!.k); } // горит — огонёк (как идёт готовка — позже)
  layout(); fill();
  if (kd.furnace) openBook({ box: cbox, type: kd.furnace as BookType, menu: () => menu, gw: 1, grid: [0], result: 2, big: true, at: [20, 34], S: () => S, changed: () => { toBar(); fill(); }, relayout: () => { layout(); fill(); } }); else closeBook();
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
    const r = craft(Array.from({ length: 9 }, (_, i) => get(i))), res = $('cres'); setIcon(res.firstChild, r ? nameOf(r.result) : ''); (res.lastChild as HTMLElement).innerHTML = decor(r?.result); }
  drawSlots(cbox, menu, S); if (open.kind.furnace) bookDraw();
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
cont.addEventListener('pointerdown', e => { const pg = (e.target as HTMLElement).closest<HTMLElement>('[data-pg]'); if (pg) { turn(+pg.dataset.pg!); fill(); } });
cont.addEventListener('click', e => { if ((e.target as HTMLElement).id !== 'cpage' || !open?.kind.lectern) return; const b = (getBe(open.parts[0].k) as any)?.Book, [p, n] = pageOf(); if (b && n) { closeContainer(); guest.read(b, p); } }); // нажал на номер страницы — читать // кафедра: листать; слоты — bindSlots
addEventListener('keydown', e => { if (!open) return; if (e.code === 'Escape' || e.code === 'KeyE' && (e.target as HTMLElement).tagName !== 'INPUT') { e.preventDefault(); e.stopImmediatePropagation(); if (e.code !== 'Escape' || !bookBack()) closeContainer(); } }, { capture: true });
addEventListener('resize', () => { if (open) { layout(); fill(); } });
// содержимое поменялось (воронка забрала, отмена) — окно показывает как есть; контейнер сломали — окно закрывается
beListeners.add(k => { if (open && open.parts.some(p => p.k === k)) fill(); });
cellListeners.add(() => { containerCheck(); fill(); });
export function containerCheck() { if (open && !hasWindow(open.k)) closeContainer(); else if (open) { const p = partsOf(open.k); if (p.length !== open.parts.length) closeContainer(); } }
