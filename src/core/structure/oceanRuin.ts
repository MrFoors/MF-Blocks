// Подводные руины (OceanRuinPieces): маленькие и большие, вокруг большой — ещё до восьми. Холодные — три слоя друг на друге: целый кирпич,
// треснувший и мшистый, каждый выщерблен по-своему. Место каждой — дно под её углом.
import type { GameRandom } from '../random.ts';
import { cross, type Piece } from './piece.ts';
import { legacyAt } from './random.ts';
import { fluid, state, type Box, type Site } from './site.ts';
import { boxOf, spin, stamp, type Template } from './template.ts';

type Pos = [number, number, number];
const ZERO: Pos = [0, 0, 0], BASE = 90, f = Math.fround, ALL = [1, 2, 3, 4, 5, 6, 7, 8], path = (kind: string, l: number[]) => l.map(i => `underwater_ruin/${kind}_${i}`);
const WARM = path('warm', ALL), BIG_WARM = path('big_warm', [4, 5, 6, 7]);
const COLD = ['brick', 'cracked', 'mossy'].map(k => path(k, ALL)), BIG_COLD = ['brick', 'cracked', 'mossy'].map(k => path('big_' + k, [1, 2, 3, 8]));
export const WARM_FILES = [...WARM, ...BIG_WARM], COLD_FILES = [...COLD, ...BIG_COLD].flat();
export const RUIN_LOOT = (warm: boolean) => ['chests/underwater_ruin_big', 'chests/underwater_ruin_small', 'archaeology/ocean_ruin_' + (warm ? 'warm' : 'cold')];

class Ruin implements Piece {
  box: Box; private t: Template; private at: Pos; private r: number; private whole: number; private big: boolean; private warm: boolean; private seed: bigint;
  constructor(t: Template, at: Pos, r: number, whole: number, big: boolean, warm: boolean, seed: bigint) { this.t = t; this.at = at; this.r = r; this.whole = f(whole); this.big = big; this.warm = warm; this.seed = seed; this.box = boxOf(t, at, r, ZERO); }
  place(w: Site, rnd: GameRandom, c: Box) {
    this.at = [this.at[0], this.floor(w, w.height(this.at[0], this.at[2], 'floor')), this.at[2]]; this.box = boxOf(this.t, this.at, this.r, ZERO); w.anchor(this.at[1]);
    const from = this.warm ? 'sand' : 'gravel';
    const marks = stamp(w, this.t, this.at, this.r, ZERO, c, rnd, { air: false, keep: (x, y, z) => legacyAt(0n, x, y, z).float() <= this.whole,
      hide: { from: 'minecraft:' + from, to: 'minecraft:suspicious_' + from, id: 'minecraft:brushable_block', table: RUIN_LOOT(this.warm)[2], limit: 5, seed: this.seed } });
    for (const { p, what } of marks) {
      if (what === 'chest') { w.set(...p, state('chest', { waterlogged: String(fluid(w.get(...p)) !== null && !w.get(...p)!.startsWith('minecraft:lava')) })); w.data.set(p.join(), { id: 'minecraft:chest', LootTable: RUIN_LOOT(this.warm)[this.big ? 0 : 1], LootTableSeed: String(rnd.long()) }); }
      if (what === 'drowned') { const dry = w.land.sea !== undefined ? p[1] > w.land.sea : fluid(w.get(...p)) !== 'water'; // в редакторе уровня моря нет: сухо там, где воды и не было
        w.mobs.push({ type: 'drowned', x: p[0] + .5, y: p[1], z: p[2] + .5, yaw: 0 }); w.set(...p, dry ? null : state('water')); }
    }
  }
  /** на склоне руина опускается до самого низкого места, если под ней слишком много пустоты */
  private floor(w: Site, y: number) {
    const [sx, , sz] = this.t.size, e = spin([sx - 1, 0, sz - 1], this.r, ZERO), x1 = this.at[0] + e[0], z1 = this.at[2] + e[2], top = y - 1; let low = 512, deep = 0;
    for (let x = Math.min(this.at[0], x1); x <= Math.max(this.at[0], x1); x++) for (let z = Math.min(this.at[2], z1); z <= Math.max(this.at[2], z1); z++) {
      let h = top; for (let s = w.get(x, h, z); (!s || /^minecraft:(water|(blue_|packed_|frosted_)?ice)\b/.test(s) || fluid(s) === 'water') && h > w.land.min; s = w.get(x, h, z)) h--;
      low = Math.min(low, h); if (h < top - 2) deep++;
    }
    return top - low > 2 && deep > Math.abs(e[0]) - 2 ? low + 1 : y;
  }
}
export const oceanRuin = (warm: boolean) => (rnd: GameRandom, x: number, z: number, t: Record<string, Template>, seed: bigint): Piece[] => {
  const out: Piece[] = [], put = (at: Pos, r: number, big: boolean, whole: number) => {
    if (warm) { const l = big ? BIG_WARM : WARM; out.push(new Ruin(t[l[rnd.int(l.length)]], at, r, whole, big, warm, seed)); return; }
    const l = big ? BIG_COLD : COLD, i = rnd.int(l[0].length); l.forEach((k, j) => out.push(new Ruin(t[k[i]], at, r, [whole, .7, .5][j], big, warm, seed)));
  };
  const near = (a: Pos, b: Pos): Box => [Math.min(a[0], b[0]), a[1], Math.min(a[2], b[2]), Math.max(a[0], b[0]), a[1], Math.max(a[2], b[2])], plus = (a: Pos, b: Pos): Pos => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const at: Pos = [x, BASE, z], r = rnd.int(4), big = rnd.float() <= f(.3); put(at, r, big, big ? .9 : .8);
  if (!big || !(rnd.float() <= f(.9))) return out;
  const own = near(at, plus(at, spin([15, 0, 15], r, ZERO))), d = (a: number, b: number) => rnd.int(b - a + 1) + a;
  // восемь мест вокруг; где руине тесно с большой — пропускаем
  const spots = ([[-16, 1, 8, 16, 1, 7], [-16, 1, 8, 0, 1, 7], [-16, 1, 8, -16, 4, 8], [0, 1, 7, 16, 1, 7], [0, 1, 7, -16, 4, 6], [16, 1, 7, 16, 3, 8], [16, 1, 7, 0, 1, 7], [16, 1, 7, -16, 4, 8]]).map(([a, b, c, e, g, h]): Pos => { const px = own[0] + a + d(b, c); return [px, BASE, own[2] + e + d(g, h)]; });
  for (let n = d(4, 8); n > 0 && spots.length; n--) { const [p] = spots.splice(rnd.int(spots.length), 1), q = rnd.int(4); if (!cross(near(p, plus(p, spin([5, 0, 6], q, ZERO))), own)) put(p, q, false, .8); }
  return out;
};
