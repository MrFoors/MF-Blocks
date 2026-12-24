// Вещи в сундуке структуры (LootTable.fill): таблица и число → что и в каких слотах. Число известно сразу, поэтому вещи кладём при
// постановке, а не при первом открытии: выйдет то же самое. ponytail: удачи нет (в игре — эффект «Удача» у открывшего)
import { GameRandom } from '../random.ts';
import { roll } from '../world/loot.ts';
import { maxStack, type Stack } from '../world/containers.ts';

const shuffle = <T>(l: T[], r: GameRandom) => { for (let i = l.length; i > 1; i--) { const k = r.int(i); [l[i - 1], l[k]] = [l[k], l[i - 1]]; } };
export function chest(table: any, seed: bigint, slots = 27): Stack[] {
  const r = new GameRandom(seed), range = (a: number, b: number) => a >= b ? a : r.int(b - a + 1) + a;
  const got = roll(table, { name: '', props: {}, rnd: r, at: () => undefined }).flatMap(i => { const m = maxStack(i.id), l = []; for (let n = i.count; n > 0; n -= m) l.push({ ...i, count: Math.min(m, n) }); return l; });
  const free = Array.from({ length: slots }, (_, i) => i); shuffle(free, r);
  // стопки делятся на части, пока есть место (shuffleAndSplitItems)
  const one = got.filter(i => i.count === 1), many = got.filter(i => i.count > 1);
  while (slots - one.length - many.length > 0 && many.length) {
    const a = many.splice(range(0, many.length - 1), 1)[0], n = range(1, Math.floor(a.count / 2)), b = { ...a, count: n }; a.count -= n;
    (a.count > 1 && r.bool() ? many : one).push(a); (b.count > 1 && r.bool() ? many : one).push(b);
  }
  one.push(...many); shuffle(one, r);
  return one.slice(0, slots).map(i => ({ Slot: free.pop()!, id: i.id, count: i.count, ...(i.components ? { components: i.components } : {}) })).sort((a, b) => a.Slot - b.Slot);
}
