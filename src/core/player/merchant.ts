// Окно торговли (MerchantMenu, MerchantContainer, MerchantResultSlot): два слота платы и товар. Сделки и счётчики ведёт ядро (entity/ai/behavior/trade.ts),
// здесь — их копия: купил — сразу видно, ядру — номер сделки. Без браузера
import { cost, findDeal, fits, sold, type Deal } from '../entity/npc/trade.ts';
import { boxMenu, same, type Inv, type It, type Menu, type Slot } from './inventory.ts';
import { maxStack } from '../world/containers.ts';

type On = { /** купил сделку номер i */ buy: (i: number) => void, /** положил плату: сошлась ли */ say: (ok: boolean) => void, drop: (it: It) => void };
export class Shop {
  deals: Deal[]; pay: (It | null)[] = [null, null]; /** выбранная сделка */ pick = 0; /** что сейчас можно взять */ now: Deal | null = null; menu: Menu; private on: On;
  constructor(inv: Inv, deals: Deal[], on: On) {
    this.deals = deals; this.on = on;
    const slot = (i: number): Slot => ({ get: () => this.pay[i], set: v => { this.pay[i] = v; this.update(); } });
    this.menu = boxMenu(inv, [slot(0), slot(1), { result: true, get: () => this.now?.out as It ?? null, set: () => { }, take: () => this.buy() }], () => [], on.drop);
    this.menu.all = () => { }; // canTakeItemForPickAll: двойной щелчок тут не собирает
  }
  /** updateSellItem: одна плата — в любом слоте, две — в любом порядке */
  update() {
    const [p, q] = this.pay, x = p ?? q, y = p ? q : null; this.now = null; if (!x) return; const find = (a: It | null, b: It | null) => { const d = findDeal(this.deals, a, b, this.pick); return d && !sold(d) ? d : null; };
    this.now = find(x, y) ?? find(y, x); this.on.say(!!this.now);
  }
  /** MerchantResultSlot.onTake */
  private buy() {
    const d = this.now, [p, q] = this.pay; if (!d) return; const n = [cost(d), d.b?.count ?? 0], [a, b] = fits(d, p, q) ? n : [n[1], n[0]], less = (it: It | null, k: number) => it && it.count > k ? { ...it, count: it.count - k } : null;
    d.uses++; this.on.buy(this.deals.indexOf(d)); this.pay = [less(p, a), less(q, b)]; this.update();
  }
  /** нажал сделку (setSelectionHint, tryMoveItems): прежняя плата — в инвентарь, новая — из него */
  choose(i: number) {
    this.pick = i; this.update(); const m = this.menu, d = this.deals[i]; for (const k of [0, 1]) { m.quick(k); if (this.pay[k]) return; } if (!d) return;
    [d.a, d.b].forEach((c, k) => { if (c) for (const s of m.slots.slice(3)) { const it = s.get(), have = this.pay[k]; if (!it || it.id !== c.id || have && !same(it, have)) continue; const max = maxStack(it.id), n = Math.min(max - (have?.count ?? 0), it.count);
      s.set(it.count > n ? { ...it, count: it.count - n } : null); this.pay[k] = { ...it, count: (have?.count ?? 0) + n }; if (this.pay[k]!.count >= max) break; } }); this.update();
  }
  close() { this.menu.close(this.pay); this.now = null; }
}
