// Портал Края: двенадцать рамок с очами (EndPortalFrameBlock.getOrCreatePortalShape). Без мира и браузера: клетки даёт get
type Get = (x: number, y: number, z: number) => string | null | undefined; type Pos = [number, number, number];
/** можно ли вставить око */ export const socket = (s: string | null | undefined) => !!s && /^minecraft:end_portal_frame\[.*eye=false/.test(s);
/** в рамку at вставили око: девять клеток портала, если она — последняя; null — рано.
 *  Ищет, как игра: угол узора — только в сторону больших x и z, портал — на три клетки назад от угла. Поэтому рамки наружу не работают, а с одной стороной наружу портал встаёт рядом с кольцом.
 *  ponytail: стоячее кольцо (его можно собрать командами) не ищем */
export function opened(get: Get, [x0, y, z0]: Pos): Pos[] | null {
  const eye = (x: number, z: number, facing: string) => { const s = get(x, y, z); return !!s && s.startsWith('minecraft:end_portal_frame') && s.includes('eye=true') && s.includes('facing=' + facing); };
  for (let z = z0; z < z0 + 5; z++) for (let x = x0; x < x0 + 5; x++) for (const a of [-1, 1]) for (const b of [-1, 1])
    if ([1, 2, 3].every(i => eye(x + a * i, z, 'north') && eye(x + a * i, z + 4 * b, 'south') && eye(x, z + b * i, 'west') && eye(x + 4 * a, z + b * i, 'east'))) return Array.from({ length: 9 }, (_, i) => [x - 3 + Math.floor(i / 3), y, z - 3 + i % 3]);
  return null;
}
