// Инвентарь игрока (правила — core/player/inventory.ts) и связь с хотбаром редактора: st.hotbar — названия первых девяти слотов.
// Инвентарь один на все режимы, как в игре: в творческом и в редакторе не кончается, в выживании предметы тратятся.
import * as mc from '../core/assets/mc.ts';
import { st, store } from './state.ts';
import { Inv, Menu, OFFHAND, bare, type It } from '../core/player/inventory.ts';
import { hurt, maxDamage } from '../core/player/gear.ts';
import { sound } from './sound.ts';
import { item, threw } from './stats.ts';

export const pinv = new Inv(); Menu.threw = threw;
/** выбранный слот — один на всех: раньше запоминался только при сохранении, и после смены слота клавишей карта и компас смотрели на прежний предмет */
Object.defineProperty(pinv, 'selected', { get: () => st.slot });
Object.defineProperty(pinv, 'strict', { get: () => own.survival });
Menu.heard = w => { sound('item.bundle.' + w, w === 'insert_fail' ? 1 : .8, w === 'insert_fail' ? 1 : .8 + Math.random() * .4); };
export const own = { /** сейчас прогулка в выживании */ survival: false, /** перерисовать хотбар (editor/tools.ts: ui) */ ui: () => { }, /** панель поменялась — модели для рук заранее (preload.ts) */ warm: () => { }, /** открыть верстак в клетке (ui/ownwin.ts) */ table: (_k: string) => { }, /** выбросить из рук: walk.ts знает, где игрок; random — в стороны (смерть) */ drop: (_: It, _random?: boolean) => { } };
/** название палитры (с вариантом) ↔ предмет игры: id и компоненты варианта */
export const fromName = (n: string, count = 1): It => { const c = mc.compOf(n); return { id: 'minecraft:' + mc.baseOf(n), count, ...(c ? { components: c } : {}) }; };
export const nameOf = (it: { id: string, components?: unknown }) => mc.fromComp(bare(it.id), it.components ?? null);
const save = () => { store.set('mfb-inv', JSON.stringify(pinv.items)); store.set('mfb-hotbar', JSON.stringify(st.hotbar)); };
/** хотбар поменяли по названиям (творческое окно, пипетка): другой предмет — один, как в игре */
export function fromBar() {
  for (let i = 0; i < 9; i++) { const c = pinv.items[i], n = st.hotbar[i] || ''; if ((c ? nameOf(c) : '') !== n) pinv.items[i] = n ? fromName(n) : null; }
  save();
}
/** инвентарь поменялся — хотбар, предмет в руке, сохранить */
export function toBar() { for (let i = 0; i < 9; i++) { const c = pinv.items[i]; st.hotbar[i] = c ? nameOf(c) : ''; } st.cur = st.hotbar[st.slot]; save(); own.ui(); }
export function loadInv() {
  try { const a = JSON.parse(store.get('mfb-inv') || '[]'); if (Array.isArray(a)) for (let i = 0; i < pinv.items.length; i++) { const it = a[i]; pinv.items[i] = it?.id && it.count > 0 ? it : null; } } catch { }
  fromBar();
}
/** предмет из руки потратился (поставил, бросил, посадил) — только в выживании; rest — что осталось вместо него (ведро, другой предмет); quiet — в статистику «использовано» не идёт */
export function spend(rest?: string, k = 1, components?: Record<string, unknown>, quiet = false) {
  if (!quiet) item('used', pinv.items[st.slot]); if (!own.survival) return; pinv.shrink(st.slot, k);
  if (rest) { const it = { id: 'minecraft:' + rest, count: 1, ...(components ? { components } : {}) } as NonNullable<(typeof pinv.items)[0]>; if (!pinv.items[st.slot]) pinv.items[st.slot] = it; else give(it); }
  toBar();
}
/** сделать то же левой рукой: на время руки меняются местами, поэтому любой предмет работает, тратится и изнашивается сам */
export function lefty<T>(f: () => T): T {
  const swap = () => { [pinv.items[st.slot], pinv.items[OFFHAND]] = [pinv.items[OFFHAND], pinv.items[st.slot]]; const c = pinv.items[st.slot]; st.hotbar[st.slot] = st.cur = c ? nameOf(c) : ''; };
  swap(); try { return f(); } finally { swap(); toBar(); }
}
/** использовал вещь, которая не тратится (статистика) */ export const usedNow = (slot = st.slot) => item('used', pinv.items[slot]);
/** выбросил из рук */ export const toss = (it: It) => { threw(it); own.drop(it); };
/** вещь сломалась (LivingEntity.breakItem) */
export const broken = () => sound('entity.item.break', .8, .8 + Math.random() * .4);
/** вещь в руке износилась на n (hurtAndBreak): сломалась — исчезает; в творческом — не изнашивается */
export function wear(n = 1, slot = st.slot, /** во что превратится, когда износится */ into?: string) {
  const it = pinv.items[slot]; if (!own.survival || !it || n <= 0 || !maxDamage(it)) return; const now = hurt(it, n); pinv.items[slot] = now ?? (into ? { id: into, count: 1 } : null); if (!now) { item('broken', it); navigator.vibrate?.(25); broken(); } toBar();
}
/** дать игроку; не влезло — на землю */
export function give(it: It) { const l = pinv.add(it); if (l) own.drop(l); toBar(); }
