// Портал Незера: рамка из обсидиана (PortalShape) — её форма, зажечь, держится ли. Без мира и браузера: клетки даёт get
type Get = (x: number, y: number, z: number) => string | null | undefined; type Pos = [number, number, number];
export type Axis = 'x' | 'z';
/** пустота рамки: ширина, высота, левый нижний угол; right — куда от него идёт ширина; full — сколько клеток уже портал */
export type Shape = { axis: Axis, right: Pos, at: Pos, width: number, height: number, full: number };
export const PORTAL = (axis: Axis) => `minecraft:nether_portal[axis=${axis}]`;
const frame = (s: string | null | undefined) => s === 'minecraft:obsidian', portal = (s: string | null | undefined) => !!s && s.startsWith('minecraft:nether_portal');
const empty = (s: string | null | undefined) => !s || /^minecraft:(air|cave_air|void_air|fire|soul_fire|nether_portal)\b/.test(s);
const MAX = 21;

/** PortalShape.findAnyShape: форма пустоты вокруг клетки вдоль оси; null — рамки нет */
export function shapeAt(get: Get, [x, y, z]: Pos, axis: Axis): Shape | null {
  const right: Pos = axis === 'x' ? [-1, 0, 0] : [0, 0, 1], [rx, , rz] = right;
  for (let i = 0; i < MAX && empty(get(x, y - 1, z)); i++) y--;
  /** сколько клеток до рамки вбок: под каждой должен быть обсидиан; 0 — рамки нет */
  const edge = (x: number, z: number, s: number) => { for (let w = 0; w <= MAX; w++) { const X = x + rx * s * w, Z = z + rz * s * w, b = get(X, y, Z); if (!empty(b)) return frame(b) ? w : 0; if (!frame(get(X, y - 1, Z))) return 0; } return 0; };
  const left = edge(x, z, -1) - 1; if (left < 0) return null; x -= rx * left; z -= rz * left;
  const width = edge(x, z, 1); if (width < 2 || width > MAX) return null;
  let full = 0, height = 0;
  rows: for (; height < MAX; height++) { const Y = y + height; if (!frame(get(x - rx, Y, z - rz)) || !frame(get(x + rx * width, Y, z + rz * width))) break;
    for (let i = 0; i < width; i++) { const s = get(x + rx * i, Y, z + rz * i); if (!empty(s)) break rows; if (portal(s)) full++; } }
  if (height < 3) return null; for (let i = 0; i < width; i++) if (!frame(get(x + rx * i, y + height, z + rz * i))) return null;
  return { axis, right, at: [x, y, z], width, height, full };
}
/** findEmptyPortalShape: пустая рамка — огонь в ней станет порталом */
export function unlit(get: Get, at: Pos): Shape | null { for (const axis of ['x', 'z'] as const) { const s = shapeAt(get, at, axis); if (s && !s.full) return s; } return null; }
/** BaseFireBlock.isPortal: огонь ставится и там, где ему не на чем гореть, — рядом с обсидианом пустой рамки */
export const kindles = (get: Get, [x, y, z]: Pos) => [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]].some(([a, b, c]) => frame(get(x + a, y + b, z + c))) && !!unlit(get, [x, y, z]);
/** createPortalBlocks: клетки, где встаёт портал */
export const cells = ({ at: [x, y, z], right, width, height }: Shape): Pos[] => Array.from({ length: width * height }, (_, i) => [x + right[0] * (i % width), y + Math.floor(i / width), z + right[2] * (i % width)]);
/** NetherPortalBlock.updateShape: рамка цела и заполнена вся */
export const holds = (get: Get, axis: string) => { const s = shapeAt(get, [0, 0, 0], axis === 'z' ? 'z' : 'x'); return !!s && s.full === s.width * s.height; };
