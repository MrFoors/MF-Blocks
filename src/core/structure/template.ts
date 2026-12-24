// Шаблон структуры — файл игры .nbt (StructureTemplate). Файлов в репозитории нет: их читает хозяин (сайт — оттуда же, откуда текстуры).
import { stateOf } from '../../formats/nbt.ts';
import type { GameRandom } from '../random.ts';
import { info } from '../world/game.ts';
import { inside } from './piece.ts';
import { rotate } from './turn.ts';
import type { Box, Mob, Site } from './site.ts';

type Pos = [number, number, number];
type Cell = { p: Pos, s: string | null, nbt?: any };
export type Template = { size: Pos, cells: Cell[], mobs: { p: Pos, cell: Pos, nbt: any }[] };

/** разобранный NBT → шаблон; порядок клеток — как у игры (целые блоки, остальные, с данными; внутри — y, x, z): по нему раздаются числа сундукам */
export function template(root: any): Template {
  const pal: string[] = (root.palette ?? root.palettes[0]).map(stateOf); // ponytail: несколько палитр (корабли) — шагом с кораблём
  const cells: Cell[] = root.blocks.map((b: any) => ({ p: [...b.pos] as Pos, s: /^minecraft:air\b/.test(pal[b.state]) ? null : pal[b.state], ...(b.nbt ? { nbt: b.nbt } : {}) }));
  const rank = (c: Cell) => c.nbt ? 2 : c.s && info(c.s)?.collision.length === 1 && info(c.s)!.sturdy === 63 ? 0 : 1;
  cells.sort((a, b) => rank(a) - rank(b) || a.p[1] - b.p[1] || a.p[0] - b.p[0] || a.p[2] - b.p[2]);
  return { size: [...root.size] as Pos, cells, mobs: (root.entities ?? []).map((e: any) => ({ p: [...e.pos], cell: [...e.blockPos], nbt: e.nbt })) };
}

/** StructureTemplate.transform без зеркала: поворот вокруг pivot; half — точка внутри клетки (моб), а не клетка */
export function spin([x, y, z]: Pos, r: number, [px, , pz]: Pos, half = 0): Pos {
  return r === 3 ? [px - pz + z, y, px + pz + half - x] : r === 1 ? [px + pz + half - z, y, pz - px + x] : r === 2 ? [px + px + half - x, y, pz + pz + half - z] : [x, y, z];
}
export function boxOf(t: Template, at: Pos, r: number, pivot: Pos): Box {
  const a = spin([0, 0, 0], r, pivot), b = spin([t.size[0] - 1, t.size[1] - 1, t.size[2] - 1], r, pivot);
  return [0, 1, 2].map(i => Math.min(a[i], b[i]) + at[i]).concat([0, 1, 2].map(i => Math.max(a[i], b[i]) + at[i])) as Box;
}
/** контейнеры со случайной добычей (RandomizableContainer): каждому игра тратит одно число, даже если таблицы нет */
const RANDOM = /^minecraft:(chest|trapped_chest|barrel|dispenser|dropper|hopper|crafter|decorated_pot|[a-z_]*shulker_box)\b/;

/** placeInWorld: клетки шаблона, которые попали в чанк; воздух ставится тоже. Возвращает метки (DATA) — что в них, решает постройка */
export function stamp(w: Site, t: Template, at: Pos, r: number, pivot: Pos, c: Box, rnd: GameRandom, mob: (id: string, nbt: any) => Partial<Mob>): { p: Pos, what: string }[] {
  const put: Pos[] = [], marks: { p: Pos, what: string }[] = [], move = (p: Pos, half = 0): Pos => { const q = spin(p, r, pivot, half); return [q[0] + at[0], q[1] + at[1], q[2] + at[2]]; };
  for (const { p, s, nbt } of t.cells) { const q = move(p); if (!inside(c, ...q)) continue;
    if (s?.startsWith('minecraft:structure_block')) { if (nbt?.metadata) marks.push({ p: q, what: nbt.metadata }); continue; } // BlockIgnoreProcessor.STRUCTURE_BLOCK
    w.set(...q, s && rotate(s, r)); put.push(q);
    if (nbt) w.data.set(q.join(), nbt); if (nbt && s && RANDOM.test(s)) rnd.long(); }
  w.marks.push(...put); w.settle(); // форма по соседям — сразу, пока следующие части не встали
  for (const { p, cell, nbt } of t.mobs) { if (!inside(c, ...move(cell))) continue; const q = move(p, 1), id = String(nbt.id).replace('minecraft:', '');
    w.mobs.push({ type: id, x: q[0], y: q[1], z: q[2], yaw: wrap(Number(nbt.Rotation?.[0] ?? 0) + r * 90), ...mob(id, nbt) }); }
  return marks;
}
const wrap = (a: number) => ((a + 180) % 360 + 360) % 360 - 180;
