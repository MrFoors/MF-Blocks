// Подозрительный песок и гравий (BrushableBlock, BrushableBlockEntity): десять взмахов кистью (не чаще раза в 10 тиков) — находка выпадает с той стороны, где чистили,
// блок становится обычным. Бросил чистить — через 40 тиков песок осыпается обратно, по два взмаха раз в 4 тика. Сыпется как песок, но рассыпается без остатка (disableDrop — entity/falling.ts).
// Счёт взмахов, как в игре, в сохранение не попадает. ponytail: LootTable в чужих картах не разыгрываем — находок там нет (в наших структурах предмет уже лежит)
import type { Redstone } from '../redstone.ts';
import { K, type Block } from './block.ts';
import { falling } from './simple.ts';
import { parse, str } from '../blocks.ts';

type Own = { n: number, reset: number, cool: number };
const kept = new WeakMap<Redstone, Map<string, Own>>(), own = (r: Redstone) => { let m = kept.get(r); if (!m) kept.set(r, m = new Map()); return m; };
/** насколько очищен (getCompletionState) */ const stage = (n: number) => n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : 3;
export const brushable = (s: string | null | undefined) => !!s && /^minecraft:suspicious_(sand|gravel)\b/.test(s);
/** данные клетки: находка и сторона, с которой чистят (hit_direction — номер стороны) */
type Thing = { id: string, count?: number, components?: unknown };
export type Find = { item?: Thing, /** то же из построек и чужих карт (beOf) */ pot?: Thing, hit_direction?: number };
export const found = (d: Find | undefined) => d?.item ?? d?.pot;
const sync = (r: Redstone, x: number, y: number, z: number, was: number, now: number) => { const s = r.get(x, y, z)!, i = parse(s); if (stage(was) !== stage(now)) { r.setBlockAndUpdate(x, y, z, str(i.name, { ...i.props, dusted: String(stage(now)) })); r.schedule(K(x, y, z), 2); } };
/** взмах кистью: 'done' — очищен (предмет и новый блок — ядру), null — просто взмах или рано */
export function brush(r: Redstone, x: number, y: number, z: number): 'done' | null {
  const k = K(x, y, z), m = own(r), t = r.time, was = parse(r.get(x, y, z)!).props.dusted, o = m.get(k), q = o && String(stage(o.n)) === was ? o : { n: 0, reset: 0, cool: 0 }; m.set(k, q); // блок сменили — счёт с нуля
  q.reset = t + 40; if (t < q.cool) return null; q.cool = t + 10; if (++q.n >= 10) { m.delete(k); return 'done'; }
  r.schedule(k, 2); sync(r, x, y, z, q.n - 1, q.n); return null;
}
export const suspicious: Block = {
  ...falling, arrive: (r, _x, _y, _z, _i, k) => r.schedule(k, 2),
  tick: (r, x, y, z, i, k) => {
    const m = own(r), q = m.get(k);
    if (q) { // checkReset
      if (r.time >= q.reset) { const was = q.n; q.n = Math.max(0, was - 2); sync(r, x, y, z, was, q.n); q.reset = r.time + 4; }
      if (!q.n) { m.delete(k); r.onSettled?.(x, y, z); } else r.schedule(k, 2);
    }
    falling.tick!(r, x, y, z, i, k);
  },
};
