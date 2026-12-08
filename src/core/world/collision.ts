// Формы столкновений, которые в игре отличаются от того, как блок выглядит (VoxelShape в коде блока).
// Забор, калитка, ограда (стена) — на вид в блок, а столкновение высотой 1.5 (24 px): перепрыгнуть нельзя. Цепь — столбик 3×3 px.
// Остальные блоки — по своей модели (форма для столкновений = как нарисован).
// Точки — в пикселях блока (0…16), как в коде игры; наружу — в координатах MF-Blocks (центр блока — 0, от -0.5 до 0.5)
// состояние «minecraft:oak_fence[east=true,north=false]» → имя и свойства (свой разбор — модуль без three.js, проверяется тестами)
const parse = (s: string) => { const m = /^([^\[]+)(?:\[(.*)\])?$/.exec(s) || [s, s, '']; const props: Record<string, string> = {};
  for (const kv of (m[2] || '').split(',')) { const [k, v] = kv.split('='); if (k && v != null) props[k.trim()] = v.trim(); } return { name: m[1], props }; };

import { info } from './game.ts';
type Px = [number, number, number, number, number, number];
const toBlock = (b: Px) => b.map(v => v / 16 - .5);

// CrossCollisionBlock.makeShapes(узел 2, ветки 2, высота 24): столб 6…10 и ветки 6…10 к соседям, всё до 24 px
const fence = (p: Record<string, string>): Px[] => {
  const out: Px[] = [[6, 0, 6, 10, 24, 10]];
  if (p.north === 'true') out.push([6, 0, 0, 10, 24, 6]);
  if (p.south === 'true') out.push([6, 0, 10, 10, 24, 16]);
  if (p.west === 'true') out.push([0, 0, 6, 6, 24, 10]);
  if (p.east === 'true') out.push([10, 0, 6, 16, 24, 10]);
  return out;
};
// WallBlock: столб 4…12 (если up), стороны (low/tall) 5…11, всё до 24 px
const wall = (p: Record<string, string>): Px[] => {
  const out: Px[] = [], on = (s?: string) => s === 'low' || s === 'tall';
  if (p.up === 'true') out.push([4, 0, 4, 12, 24, 12]);
  if (on(p.north)) out.push([5, 0, 0, 11, 24, 11]);
  if (on(p.south)) out.push([5, 0, 5, 11, 24, 16]);
  if (on(p.west)) out.push([0, 0, 5, 11, 24, 11]);
  if (on(p.east)) out.push([5, 0, 5, 16, 24, 11]);
  return out;
};
// FenceGateBlock: закрыта — доска поперёк (по оси взгляда — 6…10), 24 px; открыта — сквозь
const gate = (p: Record<string, string>): Px[] =>
  p.open === 'true' ? [] : p.facing === 'north' || p.facing === 'south' ? [[0, 0, 6, 16, 24, 10]] : [[6, 0, 0, 10, 24, 16]];

// ChainBlock: столбик 3×3 px вдоль оси (модель — скрещённые плоскости, у неё объёма нет)
const chain = (p: Record<string, string>): Px[] => p.axis === 'x' ? [[0, 6.5, 6.5, 16, 9.5, 9.5]] : p.axis === 'z' ? [[6.5, 6.5, 0, 9.5, 9.5, 16]] : [[6.5, 0, 6.5, 9.5, 16, 9.5]];

/** Форма столкновений блока: из данных игры (game.ts, getCollisionShape) — для всех блоков игры; иначе — правила ниже,
 *  если она не совпадает с моделью; null — брать из модели (чужой блок) */
export function collisionOf(state: string): number[][] | null {
  const g = info(state); if (g) return g.collision;
  const { name, props } = parse(state), n = name.replace(/^minecraft:/, '');
  if (/(^|_)chain$/.test(n)) return chain(props).map(toBlock);
  if (n === 'decorated_pot') return [[1, 0, 1, 15, 16, 15]].map(toBlock); // DecoratedPotBlock.SHAPE: горлышко сверху без столкновения
  if (/_fence_gate$/.test(n)) return gate(props).map(toBlock);
  if (/_fence$/.test(n)) return fence(props).map(toBlock);
  if (/_wall$/.test(n) && 'up' in props) return wall(props).map(toBlock);
  return null;
}
