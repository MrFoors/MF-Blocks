// Вырезанная тыква и светильник Джека (CarvedPumpkinBlock): поставили на два блока снега или на «Т» из железа — голем. Лежащая или перевёрнутая фигура — тоже
// На медном блоке — медный голем, а блок становится медным сундуком.
// ponytail: раздатчик ставит тыкву, но на голову не примеривает
import { str } from '../blocks.ts';
import { CCW, CW, DIRS, K, OPP, next, type Block, type Dir } from './block.ts';
import type { Redstone } from '../redstone.ts';

const COPPER = /^(waxed_)?(?:copper_block|(exposed|weathered|oxidized)_copper)$/;
/** getLeastOxidizedChestOfConnectedBlocks: пара сундуков — как менее окисленный; вощёный с невощёным — без воска */
const AGE = ['', 'exposed_', 'weathered_', 'oxidized_'], ageOf = (n: string) => Math.max(0, AGE.findIndex(a => a && n.includes(a)));
const fresher = (a: string, b: string) => { const wax = a.startsWith('waxed_') && b.startsWith('waxed_'); return (wax ? 'waxed_' : '') + AGE[Math.min(ageOf(a), ageOf(b))] + 'copper_chest'; };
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
    for (const d of DIRS) {
      const c = next(x, y, z, d), n = r.of(r.get(c[0], c[1], c[2]) ?? undefined)?.n, m = COPPER.exec(n ?? ''); if (!m) continue; const face = i.p.facing as Dir;
      for (const q of [[x, y, z], c]) { r.onVanish?.(q[0], q[1], q[2], r.get(q[0], q[1], q[2])!); r.setQuiet(K(q[0], q[1], q[2]), null); }
      r.onGolem?.('copper_golem', x, y, z, ['', 'exposed', 'weathered', 'oxidized'].indexOf(m[2] ?? '')); r.multi(x, y, z); r.multi(c[0], c[1], c[2]);
      const name = `${m[1] ?? ''}${m[2] ? m[2] + '_' : ''}copper_chest`, pair = (e: Dir) => { const j = r.of(r.get(...next(c[0], c[1], c[2], e)) ?? undefined); return !!j && /copper_chest$/.test(j.n) && j.p.type === 'single' && j.p.facing === face; };
      const type = pair(CW[face]) ? 'left' : pair(CCW[face]) ? 'right' : 'single', o = type === 'single' ? null : next(c[0], c[1], c[2], (type === 'left' ? CW : CCW)[face]), mate = o && r.of(r.get(...o)!), kind = mate ? fresher(name, mate.n) : name;
      r.setQuiet(K(c[0], c[1], c[2]), str(kind, { type, facing: face, waterlogged: 'false' })); if (o && mate) r.setQuiet(K(...o), str(kind, { ...mate.p, type: type === 'left' ? 'right' : 'left' })); return;
    }
  },
};
