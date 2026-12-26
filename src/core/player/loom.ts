// Окно ткацкого станка (LoomMenu): флаг, краска, предмет с узором — и список узоров; выбрал — флаг с новым слоем (не больше шести). Без браузера
import { DYES, LOOM } from '../world/gen/items.ts';
import { Menu, bare, boxMenu, type Inv, type It } from './inventory.ts';

const P = 'minecraft:banner_patterns', layers = (it: It | null) => ((it?.components as any)?.[P] ?? []) as unknown[];
const fits = [(id: string) => /_banner$/.test(id), (id: string) => id in DYES, (id: string) => id in LOOM.items];
export class Loom {
  input: (It | null)[] = [null, null, null]; menu: Menu; /** узоры на выбор */ list: string[] = []; /** какой нажат; −1 — никакой */ pick = -1; private out: It | null = null; private key = '';
  constructor(inv: Inv, drop: (it: It) => void, /** взял результат */ made: () => void) {
    const own = [0, 1, 2].map(i => ({ get: () => this.input[i], set: (v: It | null) => { this.input[i] = v; }, place: (it: It) => fits[i](bare(it.id)) }));
    const result = { result: true, get: () => this.result, set: () => { }, take: () => { this.input = this.input.map((c, i) => i === 2 ? c : c && c.count > 1 ? { ...c, count: c.count - 1 } : null); if (!this.input[0] || !this.input[1]) this.pick = -1; made(); } };
    const { slots } = boxMenu(inv, [...own, result], null, drop); // 0 — флаг, 1 — краска, 2 — узор, 3 — результат, 4…30 — инвентарь, 31…39 — хотбар
    this.menu = new Menu(inv, slots, (i, it) => { if (i === 3) return [[4, 40, true]]; if (i < 3) return [[4, 40]]; const n = fits.findIndex(f => f(bare(it.id))); return [n >= 0 ? [n, n + 1] : i < 31 ? [31, 40] : [4, 31]]; }, drop); // quickMoveStack
  }
  private woven(p: string): It | null { const [b, d] = this.input; if (!b || !d) return null; return { ...b, count: 1, components: { ...b.components as object, [P]: [...layers(b), { pattern: 'minecraft:' + p, color: bare(d.id).replace(/_dye$/, '') }] } }; }
  /** слоты поменялись (slotsChanged): выбранный узор остаётся, если есть и в новом списке */
  private sync() {
    const k = JSON.stringify(this.input); if (k === this.key) return; this.key = k; const [b, d, p] = this.input, was = this.list[this.pick]; if (!b || !d) { this.out = null; this.list = []; this.pick = -1; return; }
    this.list = p ? LOOM.items[bare(p.id)] ?? [] : LOOM.free; this.pick = this.list.length === 1 ? 0 : was === undefined ? -1 : this.list.indexOf(was); if (this.pick >= 0 && this.full) this.pick = -1; this.out = this.pick < 0 ? null : this.woven(this.list[this.pick]);
  }
  /** слоёв уже шесть — больше нельзя */
  get full() { return layers(this.input[0]).length >= 6; }
  get result() { this.sync(); return this.out; }
  choose(i: number) { this.sync(); if (i < 0 || i >= this.list.length) return; this.pick = i; this.out = this.woven(this.list[i]); }
  close() { this.menu.close(this.input); }
}
