// Поворот и зеркало состояния (BlockState.mirror, rotate). Сначала зеркало, потом поворот — как ставит игра.
import * as B from '../world/blocks.ts';

/** Mirror: lr — LEFT_RIGHT (север ↔ юг), fb — FRONT_BACK (запад ↔ восток) */
export type Mirror = 'lr' | 'fb' | null;
const SWAP: Record<string, string> = { left: 'right', right: 'left', inner_left: 'inner_right', inner_right: 'inner_left', outer_left: 'outer_right', outer_right: 'outer_left' };
export function mirror(s: string, m: Mirror): string {
  if (!m) return s; const { name, props } = B.parse(s), p: Record<string, string> = { ...props }, [a, b] = m === 'lr' ? ['north', 'south'] : ['west', 'east'];
  const flip = (d: string) => d === a ? b : d === b ? a : d, f = p.facing, turned = f === a || f === b;
  if (f) p.facing = flip(f);
  if (/_stairs$/.test(name)) { if (turned && p.shape in SWAP) p.shape = m === 'fb' && p.shape.startsWith('inner') ? p.shape : SWAP[p.shape]; } // StairBlock.mirror: у FRONT_BACK внутренние углы игра не меняет
  else if (/_door$/.test(name)) p.hinge = SWAP[p.hinge];
  // половинки сундука игра местами не меняет (ChestBlock.mirror): пара распадётся на одиночные
  if (p.rotation !== undefined) p.rotation = String(m === 'lr' ? (24 - +p.rotation) % 16 : (16 - +p.rotation) % 16);
  if (a in p && b in p) [p[a], p[b]] = [p[b], p[a]];
  return B.str(name, p); // ponytail: рельсы на поворотах и пазлы не отражаются — ни одной постройке пока не нужно
}
/** Rotation: 0 — нет, 1 — по часовой, 2 — 180°, 3 — против часовой */
export const rotate = (s: string, r: number): string => B.rotate(s, (4 - r) % 4);
