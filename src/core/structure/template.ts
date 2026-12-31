// Шаблон структуры — файл игры .nbt (StructureTemplate). Файлов в репозитории нет: их читает хозяин (сайт — оттуда же, откуда текстуры).
import { stateOf } from '../../formats/nbt.ts';
import * as B from '../world/blocks.ts';
import { GameRandom } from '../random.ts';
import { FLAG, info } from '../world/game.ts';
import { inside } from './piece.ts';
import { mirror, rotate, type Mirror } from './turn.ts';
import { legacyAt } from './random.ts';
import { fluid, state, type Box, type Mob, type Site } from './site.ts';

type Pos = [number, number, number];
export type Cell = { p: Pos, s: string | null, nbt?: any };
/** pals — клетки по палитрам: у корабля их восемь, по породам дерева */
export type Template = { size: Pos, pals: Cell[][], mobs: { p: Pos, cell: Pos, nbt: any }[] };

/** разобранный NBT → шаблон; порядок клеток — как у игры (целые блоки, остальные, с данными; внутри — y, x, z): по нему раздаются числа сундукам */
export function template(root: any): Template {
  const pals = (root.palettes ?? [root.palette]).map((l: any[]) => { const pal: string[] = l.map(e => { const s = stateOf(e), q = B.parse(s); return s.includes('[') ? B.str(q.name, q.props) : s; }); // свойства — в том же порядке, что у остального мира: иначе одна и та же плита станет двумя
    const cells: Cell[] = root.blocks.map((b: any) => ({ p: [...b.pos] as Pos, s: /^minecraft:air\b/.test(pal[b.state]) ? null : pal[b.state], ...(b.nbt ? { nbt: b.nbt } : {}) }));
    const rank = (c: Cell) => c.nbt ? 2 : c.s && (info(c.s)?.flags ?? 0) & FLAG.collisionFull ? 0 : 1;
    cells.sort((a, b) => rank(a) - rank(b) || a.p[1] - b.p[1] || a.p[0] - b.p[0] || a.p[2] - b.p[2]); return cells; });
  return { size: [...root.size] as Pos, pals, mobs: (root.entities ?? []).map((e: any) => ({ p: [...e.pos], cell: [...e.blockPos], nbt: e.nbt })) };
}

/** StructureTemplate.transform без зеркала: поворот вокруг pivot; half — точка внутри клетки (моб), а не клетка */
export function spin(p: Pos, r: number, v: Pos, half = 0): Pos { const x = p[0], y = p[1], z = p[2], px = v[0], pz = v[2]; // по номерам: разбор массива в скобках здесь стоил мусора на каждую клетку
  return r === 3 ? [px - pz + z, y, px + pz + half - x] : r === 1 ? [px + pz + half - z, y, pz - px + x] : r === 2 ? [px + px + half - x, y, pz + pz + half - z] : [x, y, z];
}
/** зеркало до поворота; half — точка внутри клетки */
const flipped = ([x, y, z]: Pos, m: Mirror | undefined, half = 0): Pos => [m === 'fb' ? half - x : x, y, m === 'lr' ? half - z : z];
export function boxOf(t: Template, at: Pos, r: number, pivot: Pos, flip: Mirror = null): Box {
  const a = spin([0, 0, 0], r, pivot), b = spin(flipped([t.size[0] - 1, t.size[1] - 1, t.size[2] - 1], flip), r, pivot), lo = (i: number) => Math.min(a[i], b[i]) + at[i], hi = (i: number) => Math.max(a[i], b[i]) + at[i];
  return [lo(0), lo(1), lo(2), hi(0), hi(1), hi(2)];
}
/** контейнеры со случайной добычей (RandomizableContainer): каждому игра тратит одно число, даже если таблицы нет */
const RANDOM = /^minecraft:((\w*copper_)?chest|trapped_chest|barrel|dispenser|dropper|hopper|crafter|decorated_pot|[a-z_]*shulker_box)\b/;

/** air: false — воздух шаблона не ставится (STRUCTURE_AND_AIR); mob — чем дополнить моба шаблона */
export type Stamp = { air?: boolean, /** в воде воду не набирать */ dry?: boolean, mob?: (id: string, nbt: any) => Partial<Mob>, /** форму не подстраивать: ставится как в шаблоне (known shape) */ still?: boolean,
  /** уцелел ли блок: обработчики шаблона; y — для случайного */ keep?: (x: number, y: number, z: number, s: string | null) => boolean, /** каждый столбик опускается на землю (GravityProcessor) */ sink?: boolean,
  /** спрятать находки (CappedProcessor), по очереди: среди всех блоков шаблона случайные limit блоков from становятся to с таблицей раскопок */ hide?: Hide[],
  /** зеркало */ flip?: Mirror, /** порча блоков (правила обработчиков): во что превратился; undefined — не ставить. Состояние — ещё не повёрнутое, x, y, z — мира */ turn?: (s: string | null, x: number, y: number, z: number) => string | null | undefined };
export type Hide = { from: string, to: string, table: string, limit: number, seed: bigint };
const UP_FIRST: Pos[] = [[0, 1, 0], [0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]], FACES: Pos[] = [...UP_FIRST, [0, -1, 0]];
/** placeInWorld: клетки шаблона, которые попали в чанк, в воде — с водой внутри. Возвращает метки (DATA) — что в них, решает постройка */
export function stamp(w: Site, t: Template, at: Pos, r: number, pivot: Pos, c: Box, rnd: GameRandom, o: Stamp = {}): { p: Pos, what: string }[] {
  const put: Pos[] = [], marks: { p: Pos, what: string }[] = [], move = (p: Pos, half = 0): Pos => { const q = spin(o.flip ? flipped(p, o.flip, half) : p, r, pivot, half); q[0] += at[0]; q[1] += at[1]; q[2] += at[2]; return q; };
  const cells = t.pals[legacyAt(0n, at[0], w.ry(at[1]), at[2]).int(t.pals.length)], own = new Set<string>(), joints: [Pos, string | null][] = [], face = (s: string) => rotate(mirror(s, o.flip ?? null), r); let dry: Pos[] = [];
  const found = new Map<Cell, Hide>(), hides = o.hide ?? []; // считается по всему шаблону, а не по чанку: в каждом чанке выйдет то же
  if (hides.length) { const all: Cell[] = [], now: string[] = []; for (const cell of cells) { let { s } = cell; if (!s && o.air === false || s?.startsWith('minecraft:structure_block')) continue; const q = move(cell.p); if (o.keep && !o.keep(q[0], w.ry(q[1]), q[2], s)) continue;
      if (o.still && s?.startsWith('minecraft:jigsaw')) { s = final(cell.nbt?.final_state); if (s === VOID) continue; } if (o.turn) { const v = o.turn(s, ...q); if (v === undefined) continue; s = v; } all.push(cell); now.push(s ? 'minecraft:' + B.parse(s).name : ''); }
    for (const h of hides) { const g = legacyAt(new GameRandom(h.seed).long(), at[0], w.ry(at[1]), at[2]), l = all.map((_, i) => i); for (let i = l.length; i > 1; i--) { const k = g.int(i); [l[i - 1], l[k]] = [l[k], l[i - 1]]; }
      let n = 0; for (const i of l) { if (n >= h.limit) break; if (now[i] === h.from && !found.has(all[i])) { found.set(all[i], h); n++; } } } }
  const o0 = move([0, 0, 0]); // клетки чужих чанков отсеиваем числами, без массива на каждую: часть обходят заново для каждого её чанка
  for (const cell of cells) { let { p, s, nbt } = cell; if (!o.flip) { const x = p[0], z = p[2], X = r === 1 ? o0[0] - z : r === 3 ? o0[0] + z : r === 2 ? o0[0] - x : o0[0] + x, Z = r === 1 ? o0[2] + x : r === 3 ? o0[2] - x : r === 2 ? o0[2] - z : o0[2] + z; if (X < c[0] || X > c[3] || Z < c[2] || Z > c[5]) continue; } const q = move(p); if (!inside(c, q[0], q[1], q[2]) || !s && o.air === false) continue;
    if (s?.startsWith('minecraft:jigsaw') && !o.still) { const v = final(nbt?.final_state); if (v !== VOID) joints.push([q, v]); nbt = undefined; } // вне пазла замок сначала встаёт сам, а блоком становится в самом конце
    else if (s?.startsWith('minecraft:jigsaw')) { s = final(nbt?.final_state); nbt = undefined; if (s === VOID || !s && o.air === false) continue; } // замок пазла после сборки — обычный блок
    if (s?.startsWith('minecraft:structure_block')) { if (nbt?.metadata) marks.push({ p: q, what: nbt.metadata }); continue; } // метка — не блок: порча её не трогает
    if (o.keep && !o.keep(q[0], w.ry(q[1]), q[2], s)) continue; const raw = q[1]; if (o.sink) q[1] = w.height(q[0], q[2], 'ground') - 1 + p[1];
    const h = found.get(cell); if (h) { s = state(h.to); nbt = { id: 'minecraft:brushable_block', LootTable: h.table, LootTableSeed: String(legacyAt(0n, q[0], w.ry(q[1]), q[2]).long()) }; }
    if (o.turn) { const v = o.turn(s, q[0], raw, q[2]); if (v === undefined) continue; s = v; if (nbt && !(s && info(s)!.flags & FLAG.blockEntity)) nbt = undefined; } // сундук утонул в лаве — данных нет
    const was = fluid(w.get(...q)), wets = fluid(s ?? undefined); w.set(...q, s && face(s)); put.push(q);
    if (wets === 'water' || wets === 'lava') own.add(q.join()); else if (s && !o.dry && SOAK.test(s)) { if (was === 'water') w.set(...q, face(soak(s))); else if (was !== 'lava') dry.push(q); }
    if (nbt) w.data.set(q.join(), nbt); if (nbt && s && RANDOM.test(s)) { const n = String(rnd.long()); if (nbt.LootTable) w.data.set(q.join(), { ...nbt, LootTable: nbt.LootTable.replace('minecraft:', ''), LootTableSeed: n }); } }
  // сухие клетки набирают воду от источника рядом (кроме воды самого шаблона), и так по цепочке
  for (let more = true; more && dry.length;) { more = false; dry = dry.filter(q => { for (const d of UP_FIRST) { const n: Pos = [q[0] + d[0], q[1] + d[1], q[2] + d[2]], f = fluid(w.get(...n)); if (f !== 'water' && f !== 'lava' || own.has(n.join())) continue;
    if (f === 'water') { const d = w.data.get(q.join()); w.set(...q, soak(w.get(...q)!)); if (d) w.data.set(q.join(), d); } more = true; return false; } return true; }); }
  if (!o.still) { const mine = new Set(put.map(q => q.join())), edge = new Map<string, Pos>(), rim: Pos[] = []; // сначала край: соседи снаружи и клетки у края (updateShapeAtEdge), потом все по порядку — забор смотрит на уже исправленную ступеньку
  for (const q of put) for (const d of FACES) { const n: Pos = [q[0] + d[0], q[1] + d[1], q[2] + d[2]], k = n.join(); if (!mine.has(k)) { edge.set(k, n); if (!d[1]) rim.push(q); } }
  w.marks.push(...edge.values(), ...rim, ...put); w.settle(); } // форма по соседям — сразу, пока следующие части не встали
  for (const [q, s] of joints) w.set(...q, s);
  for (const { p, cell, nbt } of t.mobs) { if (!inside(c, ...move(cell))) continue; const q = move(p, 1), id = String(nbt.id).replace('minecraft:', '');
    w.mobs.push({ type: id, x: q[0], y: q[1], z: q[2], yaw: wrap(Number(nbt.Rotation?.[0] ?? 0) + r * 90), ...o.mob?.(id, nbt) }); }
  return marks;
}
const VOID = 'minecraft:structure_void', final = (v = 'minecraft:air') => { const s = stateOf(v); return /^minecraft:air\b/.test(s) ? null : s.startsWith(VOID) ? VOID : state(B.parse(s).name, B.parse(s).props); };
/** клетка, которая держит воду (LiquidBlockContainer): двойная плита — нет */
const SOAK = /waterlogged=false/, soak = (s: string) => /_slab\b.*type=double/.test(s) ? s : s.replace('waterlogged=false', 'waterlogged=true');
const wrap = (a: number) => ((a + 180) % 360 + 360) % 360 - 180;
