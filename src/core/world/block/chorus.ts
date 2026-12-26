// ChorusPlantBlock, ChorusFlowerBlock: стебель тянется к соседям; без опоры ломается через тик (рост — ../aging.ts)
import { D, DIRS, HORIZ, type Block, type Dir, type Info } from './block.ts';
import { parse, str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';

type Nb = (dx: number, dy: number, dz: number) => string | null | undefined;
const name = (s: string | null | undefined) => s ? parse(s).name : 'air', air = (s: string | null | undefined) => /^(cave_|void_)?air$/.test(name(s)), PLANT = 'chorus_plant';
const linked = (s: string | null | undefined, d: Dir) => { const n = name(s); return n === PLANT || n === 'chorus_flower' || d === 'down' && n === 'end_stone'; };
/** getStateWithConnections: стебель с ветками к соседям */
export const chorusLinks = (nb: Nb) => str(PLANT, Object.fromEntries(DIRS.map(d => [d, String(linked(nb(D[d][0], D[d][1], D[d][2]), d))])));
/** стебель: на стебле или камне Края; боковая ветка — рядом со стеблем, который стоит, и не зажата сверху и снизу */
function stemHolds(nb: Nb) {
  const b = name(nb(0, -1, 0)), pinched = !air(nb(0, 1, 0)) && !air(nb(0, -1, 0)), on = (n: string) => n === PLANT || n === 'end_stone';
  for (const h of HORIZ) if (name(nb(D[h][0], 0, D[h][2])) === PLANT) { if (pinched) return false; if (on(name(nb(D[h][0], -1, D[h][2])))) return true; }
  return on(b);
}
/** цветок: на стебле или камне Края; над пустотой — ровно один сосед-стебель, остальные стороны пусты */
function flowerHolds(nb: Nb) {
  const b = nb(0, -1, 0), n = name(b); if (n === PLANT || n === 'end_stone') return true; if (!air(b)) return false;
  const near = HORIZ.map(h => nb(D[h][0], 0, D[h][2])).filter(s => !air(s)); return near.length === 1 && name(near[0]) === PLANT;
}
/** держится ли (canSurvive) */ export const chorusHolds = (n: string, nb: Nb) => n === PLANT ? stemHolds(nb) : flowerHolds(nb);
const of = (r: Redstone, x: number, y: number, z: number): Nb => (a, b, c) => r.get(x + a, y + b, z + c);
const fall: Block['tick'] = (r, x, y, z, i: Info) => { if (chorusHolds(i.n, of(r, x, y, z))) return; r.onBreak?.(x, y, z, r.get(x, y, z)!); r.setBlockAndUpdate(x, y, z, null); };
export const chorusPlant: Block = {
  shaped: (r, x, y, z, i, k, d) => { const nb = of(r, x, y, z); if (!stemHolds(nb)) return r.schedule(k, 1); const v = String(linked(nb(D[d][0], D[d][1], D[d][2]), d)); if (i.p[d] !== v) r.setQuiet(k, str(i.n, { ...i.p, [d]: v })); },
  placed: (r, x, y, z, i, k, s) => { const nb = of(r, x, y, z); if (!stemHolds(nb)) return r.schedule(k, 1); const q = chorusLinks(nb); if (q !== s) r.setQuiet(k, q); },
  tick: fall,
};
export const chorusFlower: Block = { shaped: (r, x, y, z, i, k, d) => { if (d !== 'up' && !flowerHolds(of(r, x, y, z))) r.schedule(k, 1); }, placed: (r, x, y, z, i, k) => { if (!flowerHolds(of(r, x, y, z))) r.schedule(k, 1); }, tick: fall };
