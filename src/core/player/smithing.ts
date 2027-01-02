// Окно кузнечного стола (SmithingMenu): шаблон, вещь, чем — и результат. Незерит переносит всё, что было на вещи (чары, износ, отделка); отделка — узор шаблона цветом материала. Без браузера
import { SMITH } from '../world/gen/items.ts';
import { Menu, bare, boxMenu, type Inv, type It } from './inventory.ts';

export type Trim = { material: string, pattern: string };
/** отделка вещи: материал и узор без minecraft: */
export const trimOf = (it: { components?: unknown } | null | undefined): Trim | null => { const t = (it?.components as Record<string, any> | undefined)?.['minecraft:trim']; return typeof t?.material === 'string' && typeof t.pattern === 'string' ? { material: bare(t.material), pattern: bare(t.pattern) } : null; };
const UPS = SMITH.up, UP_T = new Set(UPS.flatMap(u => u[0])), UP_W = new Set(UPS.flatMap(u => Object.keys(u[1]))), UP_A = new Set(UPS.flatMap(u => u[2])), WEAR = new Set(SMITH.wear);
/** какой слот примет предмет (RecipePropertySet): 0 — шаблон, 1 — вещь, 2 — чем */
export const fits = (slot: number, id: string) => slot === 0 ? UP_T.has(id) || id in SMITH.pattern : slot === 1 ? UP_W.has(id) || WEAR.has(id) : UP_A.has(id) || id in SMITH.material;
/** что выйдет */
export function smith(template: It | null, base: It | null, add: It | null): It | null {
  if (!template || !base || !add) return null; const t = bare(template.id), b = bare(base.id), a = bare(add.id), up = UPS.find(u => u[0].includes(t) && b in u[1] && u[2].includes(a));
  if (up) return { ...base, id: 'minecraft:' + up[1][b], count: 1 }; const pattern = SMITH.pattern[t], material = SMITH.material[a]; if (!pattern || !material || !WEAR.has(b)) return null;
  const was = trimOf(base); if (was?.pattern === pattern && was.material === material) return null; // такая уже есть
  return { ...base, count: 1, components: { ...base.components as object, 'minecraft:trim': { material: 'minecraft:' + material, pattern: 'minecraft:' + pattern } } };
}
export class Smithing {
  input: (It | null)[] = [null, null, null]; menu: Menu;
  constructor(inv: Inv, drop: (it: It) => void, /** взял результат; по какому шаблону */ made: (by: string, it: It) => void) {
    const own = [0, 1, 2].map(i => ({ get: () => this.input[i], set: (v: It | null) => { this.input[i] = v; }, place: (it: It) => fits(i, bare(it.id)) }));
    const result = { result: true, get: () => this.result, set: () => { }, take: (it: It) => { const by = bare(this.input[0]?.id ?? ''); this.input = this.input.map(c => c && c.count > 1 ? { ...c, count: c.count - 1 } : null); made(by, it); } };
    const { slots } = boxMenu(inv, [...own, result], null, drop); // 0…2 — что кладут, 3 — результат, 4…30 — инвентарь, 31…39 — хотбар
    this.menu = new Menu(inv, slots, (i, it) => i === 3 ? [[4, 40, true]] : i < 3 ? [[4, 40]] : [0, 1, 2].some(n => !this.input[n] && fits(n, bare(it.id))) ? [[0, 3]] : [i < 31 ? [31, 40] : [4, 31]], drop); // quickMoveStack
  }
  get result() { return smith(this.input[0], this.input[1], this.input[2]); }
  /** всё положено, а ничего не вышло — крест на стрелке */
  get wrong() { return this.input.every(Boolean) && !this.result; }
  close() { this.menu.close(this.input); }
}
