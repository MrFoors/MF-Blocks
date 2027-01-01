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

// ─── ВЫХОД С ДРУГОЙ СТОРОНЫ (PortalForcer) ───
/** прямоугольник портала: нижний угол (меньшие x и z), ширина вдоль оси, высота */
export type Gate = { at: Pos, axis: Axis, width: number, height: number };
/** портал вокруг клетки; null — здесь не портал. ponytail: целая рамка — всегда прямоугольник, поэтому без поиска наибольшего (getLargestRectangleAround) */
export function gateAt(get: Get, [x, y, z]: Pos): Gate | null {
  const s = get(x, y, z); if (!portal(s)) return null; const axis: Axis = s!.includes('axis=z') ? 'z' : 'x', dx = axis === 'x' ? 1 : 0, dz = 1 - dx; let width = 1, height = 1;
  for (let i = 0; i < MAX && get(x, y - 1, z) === s; i++) y--; for (let i = 0; i < MAX && get(x - dx, y, z - dz) === s; i++) { x -= dx; z -= dz; }
  while (width < MAX && get(x + dx * width, y, z + dz * width) === s) width++; while (height < MAX && get(x, y + height, z) === s) height++;
  return { at: [x, y, z], axis, width, height };
}
/** что порталу надо от мира: top — первая свободная клетка над тем, что держит или течёт (MOTION_BLOCKING); max — верхняя клетка, где можно строить; yields — уступает место и не жидкость */
export type Site = { min: number, max: number, top: (x: number, z: number) => number, yields: (x: number, y: number, z: number) => boolean, solid: (x: number, y: number, z: number) => boolean };
/** столбцы вокруг — по спирали от середины (BlockPos.spiralAround: восток, юг) */
function* spiral(x: number, z: number, r: number): Generator<[number, number]> {
  const D = [[1, 0], [0, 1], [-1, 0], [0, -1]]; z++; for (let leg = -1, size = 0, i = 0; ;) { const d = D[(leg + 4) % 4]; x += d[0]; z += d[1]; if (i >= size) { if (leg >= 4 * r) return; leg++; i = 0; size = (leg >> 1) + 1; } i++; yield [x, z]; }
}
/** createPortal: где встанет новый портал и что для него поставить; сначала обсидиан и воздух (с оповещениями), потом сам портал — без них */
export function raise(w: Site, [ox, oy, oz]: Pos, axis: Axis): { gate: Gate, frame: [Pos, string | null][] } {
  const dx = axis === 'x' ? 1 : 0, dz = 1 - dx, /* поперёк: по часовой от оси */ cx = axis === 'x' ? 0 : -1, cz = axis === 'x' ? 1 : 0;
  const hosts = (x: number, y: number, z: number, off: number) => { for (let a = -1; a < 3; a++) for (let h = -1; h < 4; h++) { const X = x + dx * a + cx * off, Z = z + dz * a + cz * off; if (h < 0 ? !w.solid(X, y + h, Z) : !w.yields(X, y + h, Z)) return false; } return true; };
  let full = Infinity, part = Infinity, best: Pos | null = null, spare: Pos | null = null; const frame: [Pos, string | null][] = [];
  for (const [x, z] of spiral(ox, oz, 16)) for (let y = Math.min(w.max, w.top(x, z)); y >= w.min; y--) {
    if (!w.yields(x, y, z)) continue; const high = y; while (y > w.min && w.yields(x, y - 1, z)) y--;
    if (y + 4 > w.max || high - y > 0 && high - y < 3 || !hosts(x, y, z, 0)) continue;
    const d = (x - ox) ** 2 + (y - oy) ** 2 + (z - oz) ** 2; if (d < full && hosts(x, y, z, -1) && hosts(x, y, z, 1)) { full = d; best = [x, y, z]; } if (full === Infinity && d < part) { part = d; spare = [x, y, z]; }
  }
  best ??= spare; if (!best) { // места нет — площадка в воздухе или в породе
    best = [ox - dx, Math.max(Math.max(w.min + 1, 70), Math.min(w.max - 9, oy)), oz - dz];
    for (let b = -1; b < 2; b++) for (let a = 0; a < 2; a++) for (let h = -1; h < 3; h++) frame.push([[best[0] + a * dx + b * cx, best[1] + h, best[2] + a * dz + b * cz], h < 0 ? 'minecraft:obsidian' : null]);
  }
  const [x, y, z] = best; for (let a = -1; a < 3; a++) for (let h = -1; h < 4; h++) if (a === -1 || a === 2 || h === -1 || h === 3) frame.push([[x + a * dx, y + h, z + a * dz], 'minecraft:obsidian']);
  return { gate: { at: best, axis, width: 2, height: 3 }, frame };
}
/** клетки самого портала */ export const sheet = ({ at: [x, y, z], axis, width, height }: Gate): Pos[] => Array.from({ length: width * height }, (_, i) => [x + (axis === 'x' ? i % width : 0), y + Math.floor(i / width), z + (axis === 'z' ? i % width : 0)]);
const part01 = (v: number, n: number) => Math.max(0, Math.min(1, v / n));
/** место внутри портала: вдоль, вверх, поперёк (PortalShape.getRelativePosition); p — ноги, координаты игры */
export function within(g: Gate, p: Pos, wide: number, tall: number): Pos { const a = g.axis === 'x' ? 0 : 2, w = g.width - wide, h = g.height - tall; return [w > 0 ? part01(p[a] - g.at[a] - wide / 2, w) : .5, h > 0 ? part01(p[1] - g.at[1], h) : 0, p[2 - a] - g.at[2 - a] - .5]; }
/** куда поставить вышедшего и на сколько повернуть (createDimensionTransition) */
export function out(g: Gate, from: Axis, [r, u, f]: Pos, wide: number, tall: number): { at: Pos, turn: number } { const along = wide / 2 + (g.width - wide) * r, [x, y, z] = g.at, up = y + (g.height - tall) * u; return { at: g.axis === 'x' ? [x + along, up, z + .5 + f] : [x + .5 + f, up, z + along], turn: from === g.axis ? 0 : 90 }; }
