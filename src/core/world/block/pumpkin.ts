// Вырезанная тыква и светильник Джека (CarvedPumpkinBlock): поставили на два блока снега или на «Т» из железа — голем. Лежащая или перевёрнутая фигура — тоже
// ponytail: медный голем (тыква на медном блоке) — вместе с самим мобом; раздатчик ставит тыкву, но на голову не примеривает
import { DIRS, K, OPP, next, type Block, type Dir } from './block.ts';
import type { Redstone } from '../redstone.ts';

const HEAD = /^(carved_pumpkin|jack_o_lantern)$/;
/** фигура от тыквы в сторону d (вниз — стоя): клетки, которые исчезнут; руки — вдоль arm */
function figure(r: Redstone, x: number, y: number, z: number, d: Dir, arm: Dir | null) {
  const at = (c: number[]) => r.of(r.get(c[0], c[1], c[2]) ?? undefined)?.n ?? 'air', chest = next(x, y, z, d), legs = next(x, y, z, d, 2), what = arm ? 'iron_block' : 'snow_block';
  if (at(chest) !== what || at(legs) !== what) return null; const cells = [[x, y, z], chest, legs]; if (!arm) return { type: 'snow_golem', cells, legs };
  for (const a of [arm, OPP[arm]]) { const hand = next(...chest, a); if (at(hand) !== what || !/^(cave_|void_)?air$/.test(at(next(x, y, z, a))) || !/^(cave_|void_)?air$/.test(at(next(...legs, a)))) return null; cells.push(hand); }
  return { type: 'iron_golem', cells, legs };
}
export const pumpkin: Block = {
  placed: (r, x, y, z, i, k, _s, pre) => {
    const was = pre?.get(k); if (was && r.of(was)?.n === i.n || !HEAD.test(i.n)) return;
    for (const arms of [false, true]) for (const d of DIRS) for (const arm of arms ? DIRS.filter((_a, n) => n % 2 === 0) : [null]) {
      if (arm && (arm === d || arm === OPP[d])) continue; const f = figure(r, x, y, z, d, arm); if (!f) continue;
      for (const c of f.cells) { r.onVanish?.(c[0], c[1], c[2], r.get(c[0], c[1], c[2])!); r.setQuiet(K(c[0], c[1], c[2]), null); } // флаг 2: соседи узнают после голема
      r.onGolem?.(f.type, f.legs[0], f.legs[1], f.legs[2]); for (const c of f.cells) r.multi(c[0], c[1], c[2]); return;
    }
  },
};
