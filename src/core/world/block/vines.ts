// GrowingPlantHeadBlock, GrowingPlantBodyBlock: плачущие, вьющиеся и пещерные лозы, ламинария. За верхушкой выросла новая — она становится стеблем;
// верхушку срезали — стебель сам становится верхушкой со случайным возрастом; опоры нет — ломается по блоку за тик (рост — ../grow.ts)
import { parse, str } from '../blocks.ts';
import { survives } from '../support.ts';
import type { Redstone } from '../redstone.ts';
import { D, OPP, next, type Block, type Dir, type Info } from './block.ts';

const way = (n: string): Dir => /^(kelp|twisting)/.test(n) ? 'up' : 'down', kin = (n: string) => n.replace(/_plant$/, '');
const same = (n: string, s: string | null | undefined) => !!s && kin(parse(s).name) === kin(n);
const holds = (r: Redstone, x: number, y: number, z: number, s: string) => survives(s, (a, b, c) => r.get(x + a, y + b, z + c) ?? undefined, y - r.min);
const berries = (i: Info): Record<string, string> => i.p.berries ? { berries: i.p.berries } : {};
const tick: Block['tick'] = (r, x, y, z, i) => { const s = r.get(x, y, z)!; if (holds(r, x, y, z, s)) return; r.onBreak?.(x, y, z, s); r.setBlockAndUpdate(x, y, z, kin(i.n) === 'kelp' ? 'minecraft:water[level=0]' : null); };
export const vineHead: Block = {
  shaped: (r, x, y, z, i, k, d, s) => {
    const g = way(i.n), body = () => r.setQuiet(k, str(i.n + '_plant', berries(i)));
    if (d === OPP[g]) { if (!holds(r, x, y, z, s)) r.schedule(k, 1); else if (same(i.n, r.get(...next(x, y, z, g)))) return body(); }
    if (d === g && same(i.n, r.get(...next(x, y, z, g)))) body();
  }, tick,
};
export const vineBody: Block = {
  shaped: (r, x, y, z, i, k, d, s) => {
    const g = way(i.n); if (d === OPP[g] && !holds(r, x, y, z, s)) r.schedule(k, 1);
    if (d === g && !same(i.n, r.get(x + D[g][0], y + D[g][1], z + D[g][2]))) r.setQuiet(k, str(kin(i.n), { age: String(r.sprouts?.(x, y, z) ?? Math.floor(Math.random() * 25)), ...berries(i) }));
  }, tick,
};
