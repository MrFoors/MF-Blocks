// Окно стола зачарования (EnchantmentMenu): вещь и лазурит, три предложения по зерну игрока и числу полок. Без браузера
import { TABLE } from '../world/gen/items.ts';
import { GameRandom } from '../random.ts';
import { enchant } from '../entity/npc/trade.ts';
import { Menu, bare, boxMenu, type Inv, type It } from './inventory.ts';

const M = 'minecraft:', ENCH = M + 'enchantments', LAPIS = M + 'lapis_lazuli', comps = (it: It) => (it.components ?? {}) as Record<string, any>;
/** isEnchantable: умеет и ещё без чар */
const bareOf = (it: It | null): it is It => { if (!it || !TABLE.able[bare(it.id)]) return false; const e = comps(it)[ENCH]; return !Object.keys(e?.levels ?? e ?? {}).length; };
/** cost — какой нужен уровень (0 — предложения нет), clue — подсказка: чара и уровень */
export type Offer = { cost: number, clue: [string, number] | null };
/** getEnchantmentList: что ляжет; случайное — дальше по нему же */
function roll(it: It, slot: number, cost: number, seed: number, r: GameRandom) {
  r.seed(BigInt(seed + slot | 0)); const id = bare(it.id), l = enchant(r, id, cost, TABLE.list, TABLE.able[id], e => TABLE.sets[TABLE.on[e]] ?? []); if (id === 'book' && l.length > 1) l.splice(r.int(l.length), 1); return l;
}
/** slotsChanged, getEnchantmentCost; n — сколько полок достаёт */
export function offers(it: It | null, n: number, seed: number): Offer[] {
  if (!bareOf(it)) return [0, 1, 2].map(() => ({ cost: 0, clue: null })); const r = new GameRandom(BigInt(seed)); n = Math.min(15, n);
  const costs = [0, 1, 2].map(i => { const v = r.int(8) + 1 + (n >> 1) + r.int(n + 1), c = i === 0 ? Math.max(Math.trunc(v / 3), 1) : i === 1 ? Math.trunc(v * 2 / 3) + 1 : Math.max(v, n * 2); return c < i + 1 ? 0 : c; });
  return costs.map((cost, i) => { const l = cost ? roll(it, i, cost, seed, r) : []; return { cost, clue: l.length ? l[r.int(l.length)] : null }; });
}

type Env = { free: () => boolean, /** уровней у игрока */ level: () => number, shelves: () => number, /** зерно игрока (enchantmentSeed) */ seed: () => number };
export class Enchanting {
  input: (It | null)[] = [null, null]; menu: Menu; private o: Env; private made: (levels: number) => void; private was = ''; private got: Offer[] = [];
  constructor(inv: Inv, drop: (it: It) => void, o: Env, /** зачаровал: сколько уровней отдать; зерно — новое */ made: (levels: number) => void) {
    this.o = o; this.made = made; const slot = (i: number, more: object) => ({ get: () => this.input[i], set: (v: It | null) => { this.input[i] = v; }, ...more });
    const { slots } = boxMenu(inv, [slot(0, { max: () => 1 }), slot(1, { place: (it: It) => it.id === LAPIS })], null, drop); // 0 — вещь, 1 — лазурит, 2…28 — инвентарь, 29…37 — хотбар
    this.menu = new Menu(inv, slots, (i, it) => i < 2 ? [[2, 38, true]] : it.id === LAPIS ? [[1, 2]] : this.input[0] ? [] : [[0, 1]], drop); // quickMoveStack
  }
  get lapis() { return this.input[1]?.count ?? 0; }
  get now() { const n = this.o.shelves(), k = JSON.stringify([this.input[0], n, this.o.seed()]); if (k !== this.was) { this.was = k; this.got = offers(this.input[0], n, this.o.seed()); } return this.got; }
  /** хватает ли лазурита и уровней на i-е предложение */
  may(i: number) { const { cost } = this.now[i]; return cost > 0 && (this.o.free() || this.lapis > i && this.o.level() > i && this.o.level() >= cost); }
  /** clickMenuButton */
  click(i: number) {
    const it = this.input[0], b = this.input[1]; if (!it || !this.may(i)) return false; const l = roll(it, i, this.now[i].cost, this.o.seed(), new GameRandom(0n)); if (!l.length) return true;
    const book = bare(it.id) === 'book'; this.input[0] = { ...it, id: book ? M + 'enchanted_book' : it.id, components: { ...comps(it), [book ? M + 'stored_enchantments' : ENCH]: Object.fromEntries(l.map(([e, n]) => [M + e, n])) } };
    if (b && !this.o.free()) this.input[1] = b.count > i + 1 ? { ...b, count: b.count - i - 1 } : null; this.made(i + 1); return true;
  }
  close() { this.menu.close(this.input); }
}
