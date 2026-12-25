// Череп скелета-иссушителя (WitherSkullBlock): три черепа на «Т» из песка или земли душ — иссушитель. Фигура может лежать или стоять вверх ногами
import { D, DIRS, K, OPP, next, type Block, type Dir } from './block.ts';

const SKULL = /^wither_skeleton_(wall_)?skull$/, BASE = /^soul_(sand|soil)$/, AIR = /^(cave_|void_)?air$/;
export const witherSkull: Block = {
  placed: (r, x, y, z, i, k, _s, pre) => {
    const was = pre?.get(k); if (was && r.of(was)?.n === i.n || r.peaceful?.()) return; const at = (c: number[]) => r.of(r.get(c[0], c[1], c[2]) ?? undefined)?.n ?? 'air';
    for (const down of DIRS) for (const arm of ['up', 'south', 'east'] as Dir[]) for (const shift of [-1, 0, 1]) {
      if (arm === down || arm === OPP[down]) continue; const row = (n: number) => { const c = next(...next(x, y, z, arm, shift), down, n); return [next(...c, arm, -1), c, next(...c, arm)]; }, heads = row(0), body = row(1), legs = row(2);
      if (!heads.every(c => SKULL.test(at(c))) || !body.every(c => BASE.test(at(c))) || !BASE.test(at(legs[1])) || !AIR.test(at(legs[0])) || !AIR.test(at(legs[2]))) continue;
      const cells = [...heads, ...body, legs[1]]; for (const c of cells) { r.onVanish?.(c[0], c[1], c[2], r.get(c[0], c[1], c[2])!); r.setQuiet(K(c[0], c[1], c[2]), null); }
      r.onGolem?.('wither', ...legs[1], D[down][0] || D[arm][0] ? 90 : 0); /* поворот: смотрит ли фигура вдоль x */ for (const c of cells) r.multi(c[0], c[1], c[2]); return;
    }
  },
};
