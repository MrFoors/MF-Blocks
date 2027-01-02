// Окно камнереза (StonecutterMenu): слот камня, список того, что из него пилится, и результат. Без браузера
import { CUT } from '../world/gen/items.ts';
import { Menu, bare, boxMenu, type Inv, type It } from './inventory.ts';

export class Cutter {
  /** камень */ input: (It | null)[] = [null]; /** выбранный рецепт; −1 — никакой */ pick = -1; menu: Menu; private was = '';
  constructor(inv: Inv, drop: (it: It) => void, /** взял результат */ cut: (it: It, from: string) => void) {
    const result = { result: true, get: () => { const r = this.list[this.pick]; return r ? { id: 'minecraft:' + r[0], count: r[1] } : null; }, set: () => { }, take: (it: It) => { const c = this.input[0]; this.put(c && c.count > 1 ? { ...c, count: c.count - 1 } : null); cut(it, bare(c?.id ?? '')); } };
    const { slots } = boxMenu(inv, [{ get: () => this.input[0], set: v => this.put(v) }, result], null, drop); // 0 — камень, 1 — результат, 2…28 — инвентарь, 29…37 — хотбар
    this.menu = new Menu(inv, slots, (i, it) => i === 1 ? [[2, 38, true]] : i === 0 ? [[2, 38]] : CUT[bare(it.id)] ? [[0, 1]] : [i < 29 ? [29, 38] : [2, 29]], drop); // quickMoveStack
  }
  /** что пилится (selectByInput) */
  get list() { const c = this.input[0]; return c && CUT[bare(c.id)] || []; }
  /** slotsChanged: другой камень — выбор сбрасывается */
  private put(v: It | null) { this.input[0] = v; const id = v ? v.id : ''; if (id !== this.was) { this.was = id; this.pick = -1; } }
  choose(i: number) { if (i >= 0 && i < this.list.length) this.pick = i; }
  close() { this.menu.close(this.input); }
}
