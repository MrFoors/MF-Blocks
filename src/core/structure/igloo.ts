// Иглу (IglooPieces): купол, а в половине случаев под ним лестница и подвал с жителем и зомби-жителем. Высоту даёт земля у входа.
import type { GameRandom } from '../random.ts';
import type { Piece } from './piece.ts';
import { state, type Box, type Mob, type Site } from './site.ts';
import { boxOf, spin, stamp, type Template } from './template.ts';

type Pos = [number, number, number];
const PART: Record<string, { pivot: Pos, off: Pos }> = { top: { pivot: [3, 5, 5], off: [0, 0, 0] }, middle: { pivot: [1, 3, 1], off: [2, -3, 4] }, bottom: { pivot: [3, 6, 7], off: [0, -3, -2] } };
const BASE = 90; // высота, от которой игра считает части

/** житель и зомби-житель подвала: профессия, уровень, сделки — из шаблона */
const folk = (_: string, n: any): Partial<Mob> => { const d = n.VillagerData; if (!d) return {}; const s = (v: string) => v.replace('minecraft:', ''), good = (g: any) => ({ id: g.id, count: Number(g.count ?? 1) });
  return { vil: { type: s(d.type), job: s(d.profession), rank: Number(d.level), xp: Number(n.Xp ?? 0), ...(n.Offers ? { deals: n.Offers.Recipes.map((o: any) => ({ a: good(o.buy), out: good(o.sell), uses: Number(o.uses), max: Number(o.maxUses), xp: 1, k: 0, demand: 0 })) } : {}) } }; };

export class IglooPart implements Piece {
  box: Box; readonly part: string; private t: Template; private r: number; private at: Pos;
  constructor(t: Template, part: string, [x, y, z]: Pos, r: number, depth: number) {
    const o = PART[part].off; this.t = t; this.part = part; this.r = r; this.at = [x + o[0], y + o[1] - depth, z + o[2]]; this.box = boxOf(t, this.at, r, PART[part].pivot);
  }
  place(w: Site, rnd: GameRandom, c: Box) {
    const { pivot, off } = PART[this.part], e = spin([3 - off[0], 0, -off[2]], this.r, pivot); // клетка у входа
    const h = w.height(this.at[0] + e[0], this.at[2] + e[2], 'ground'), at: Pos = [this.at[0], this.at[1] + h - BASE - 1, this.at[2]];
    this.box = boxOf(this.t, at, this.r, pivot);
    for (const { p, what } of stamp(w, this.t, at, this.r, pivot, c, rnd, { mob: folk })) { if (what !== 'chest') continue;
      w.set(...p, null); const q = [p[0], p[1] - 1, p[2]].join(); if (w.data.has(q)) w.data.set(q, { id: 'minecraft:chest', LootTable: 'chests/igloo_chest', LootTableSeed: String(rnd.long()) }); }
    if (this.part !== 'top') return; // подвала нет — люк под ковром не нужен: снег
    const d = spin([3, 0, 5], this.r, pivot), p: Pos = [at[0] + d[0], at[1] + d[1], at[2] + d[2]], under = w.get(p[0], p[1] - 1, p[2]);
    if (under && !under.startsWith('minecraft:ladder')) w.set(...p, state('snow_block'));
  }
}
export function igloo(rnd: GameRandom, x: number, z: number, t: Record<string, Template>): Piece[] {
  const r = rnd.int(4), at: Pos = [x, BASE, z], out: Piece[] = [], part = (n: string, depth: number) => out.push(new IglooPart(t['igloo/' + n], n, at, r, depth));
  if (rnd.double() < .5) { const deep = rnd.int(8) + 4; part('bottom', deep * 3); for (let i = 0; i < deep - 1; i++) part('middle', i * 3); }
  part('top', 0); return out;
}
