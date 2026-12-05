// OptiFine CTM («соединённые текстуры») из ресурспака: optifine/ctm/**/*.properties. Методы — как в OptiFine/Continuity:
// random (с весами), repeat, fixed, horizontal, vertical, horizontal+vertical, vertical+horizontal, top, ctm (47 плиток),
// ctm_compact (5 плиток → 4 четверти), overlay (17 плиток: края от соседей) и overlay_random/repeat/fixed/ctm (слой поверх грани).
// Таблицы плиток — из мода Continuity (MIT). Без three и DOM — проверяется тестом (tests/ctm.test.ts).

export type Rule = {
  method: string,               // без overlay_: random | repeat | fixed | horizontal | vertical | horizontal+vertical | vertical+horizontal | top | ctm | ctm_compact | overlay
  overlay: boolean,             // слой поверх грани (overlay, overlay_*) — сама грань остаётся
  tiles: string[],              // '<default>' — исходная текстура; 'optifine/…' — от assets/minecraft; иначе — от textures/
  w: number, h: number,         // repeat: размер картинки в блоках
  faces: Set<string> | null,    // на каких гранях (null — на всех)
  tex: Set<string> | null,      // matchTiles: 'block/grass_block_top'
  blocks: B[] | null,           // matchBlocks
  sym: string,                  // random: none | opposite | all
  weights: number[] | null,     // random: накопленные веса
  connect: string,              // с кем соединяется: block | tile | state
  ctex: Set<string> | null, cblocks: B[] | null, // overlay: от каких соседей (connectTiles / connectBlocks)
  tintIndex: number, tintBlock: string | null,   // overlay: тон слоя
};
type B = { name: string, props: Record<string, string> };

const FACE_SETS: Record<string, string[]> = {
  top: ['up'], bottom: ['down'], sides: ['north', 'south', 'east', 'west'], all: ['up', 'down', 'north', 'south', 'east', 'west'],
  up: ['up'], down: ['down'], north: ['north'], south: ['south'], east: ['east'], west: ['west'],
};
// './13.png' — плитка рядом с .properties: цепочка (плитка одного правила подменяется другим, как у полок Patrix)
const texName = (t: string, dir = '') => { t = t.replace(/^minecraft:/, '').replace(/\.png$/, ''); return t.startsWith('./') ? dir + t.slice(1) : t.includes('/') ? t : 'block/' + t; };
function tilePath(t: string, dir: string) {
  if (t === '<default>' || t === '<skip>') return t;
  t = t.replace(/^minecraft:/, '').replace(/\.png$/, '');
  if (t.startsWith('textures/')) return t.slice(9);
  if (t.startsWith('optifine/') || t.includes('/')) return t;
  return dir + '/' + t; // файл рядом с .properties
}

// text — содержимое .properties, dir — его папка от assets/minecraft (optifine/ctm/…)
export function parseRule(text: string, dir: string): Rule | null {
  const p: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) { const m = /^\s*([\w.]+)\s*=\s*(.*?)\s*$/.exec(line); if (m && !line.trim().startsWith('#')) p[m[1]] = m[2]; }
  const NEED = { random: 1, repeat: 1, fixed: 1, horizontal: 4, vertical: 4, 'horizontal+vertical': 7, 'vertical+horizontal': 7, top: 1, ctm: 47, ctm_compact: 5, overlay: 17 };
  const ALIAS = { glass: 'ctm', bookshelf: 'horizontal', sandstone: 'top', 'h+v': 'horizontal+vertical', 'v+h': 'vertical+horizontal' };
  let method = ALIAS[p.method] || p.method || 'ctm'; const overlay = method.startsWith('overlay');
  if (overlay && method !== 'overlay') method = method.slice(8);
  if (!NEED[method] || overlay && !/^(overlay|random|repeat|fixed|ctm)$/.test(method)) return null;
  const tiles: string[] = [];
  for (const tok of (p.tiles || '').split(/\s+/).filter(Boolean)) {
    const r = /^(\d+)-(\d+)$/.exec(tok);
    if (r) for (let i = +r[1]; i <= +r[2]; i++) tiles.push(tilePath(String(i), dir));
    else tiles.push(tilePath(tok, dir));
  }
  if (!tiles.length) return null;
  const w = +p.width || 1, h = +p.height || 1;
  if (tiles.length < (method === 'repeat' ? w * h : NEED[method])) return null;
  const faces = p.faces ? new Set(p.faces.split(/\s+/).flatMap(f => FACE_SETS[f] || [])) : null;
  const tex = p.matchTiles ? new Set(p.matchTiles.split(/\s+/).filter(Boolean).map(t => texName(t, dir))) : null;
  const blocks = p.matchBlocks ? blockList(p.matchBlocks) : null;
  const ctex = p.connectTiles ? new Set(p.connectTiles.split(/\s+/).filter(Boolean).map(t => texName(t, dir))) : null;
  let weights: number[] | null = null;
  if (p.weights) { let acc = 0; weights = p.weights.split(/[\s,]+/).filter(Boolean).map(w => acc += Math.max(0, +w || 0)); if (weights.length !== tiles.length || !acc) weights = null; }
  if (!tex && !blocks) return null;
  return { method, overlay, tiles, w, h, faces, tex, blocks, sym: p.symmetry || 'none', weights, connect: p.connect || (blocks ? 'block' : 'tile'),
    ctex, cblocks: p.connectBlocks ? blockList(p.connectBlocks) : null, tintIndex: p.tintIndex != null ? +p.tintIndex : -1, tintBlock: p.tintBlock ? p.tintBlock.replace(/^minecraft:/, '').split(':')[0] : null };
}
function blockList(v: string): B[] {
  return v.split(/\s+/).filter(Boolean).map(b => {
    const parts = b.replace(/^minecraft:/, '').split(':'), props: Record<string, string> = {};
    for (const kv of parts.slice(1)) { const [k, v] = kv.split('='); if (v !== undefined) props[k] = v; }
    return { name: parts[0], props };
  });
}

// подходит ли правило: текстура грани, блок с его свойствами, сторона грани в мире
export function matches(r: Rule, tex: string, name: string, props: Record<string, string>, face: string) {
  if (r.faces && !r.faces.has(face)) return false;
  if (r.tex && !r.tex.has(tex)) return false;
  if (r.blocks && !inBlocks(r.blocks, name, props)) return false;
  return true;
}
export const inBlocks = (l: B[], name: string, props: Record<string, string>) => l.some(b => b.name === name && Object.entries(b.props).every(([k, v]) => v.split(',').includes(String(props[k]))));

const mod = (a: number, n: number) => ((a % n) + n) % n;
const hash = (x: number, y: number, z: number, f: number) => { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(f + 1, 2654435761); h ^= h >>> 13; h = Math.imul(h, 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const FI = { up: 0, down: 1, north: 2, south: 3, west: 4, east: 5 };
// у грани — соседи в мире, как они видны на текстуре: влево, вниз, вправо, вверх (верх картинки у up — север, у down — юг)
const LDRU: Record<string, number[][]> = {
  south: [[-1, 0, 0], [0, -1, 0], [1, 0, 0], [0, 1, 0]], north: [[1, 0, 0], [0, -1, 0], [-1, 0, 0], [0, 1, 0]],
  east: [[0, 0, 1], [0, -1, 0], [0, 0, -1], [0, 1, 0]], west: [[0, 0, -1], [0, -1, 0], [0, 0, 1], [0, 1, 0]],
  up: [[-1, 0, 0], [0, 0, 1], [1, 0, 0], [0, 0, -1]], down: [[-1, 0, 0], [0, 0, -1], [1, 0, 0], [0, 0, 1]],
};
// связи (биты: лево, лево-низ, низ, низ-право, право, право-верх, верх, верх-лево) → плитка 0–46; таблица — из Continuity (MIT)
const CTM47 = [0, 3, 0, 3, 12, 5, 12, 15, 0, 3, 0, 3, 12, 5, 12, 15, 1, 2, 1, 2, 4, 7, 4, 29, 1, 2, 1, 2, 13, 31, 13, 14,
  0, 3, 0, 3, 12, 5, 12, 15, 0, 3, 0, 3, 12, 5, 12, 15, 1, 2, 1, 2, 4, 7, 4, 29, 1, 2, 1, 2, 13, 31, 13, 14,
  36, 17, 36, 17, 24, 19, 24, 43, 36, 17, 36, 17, 24, 19, 24, 43, 16, 18, 16, 18, 6, 46, 6, 21, 16, 18, 16, 18, 28, 9, 28, 22,
  36, 17, 36, 17, 24, 19, 24, 43, 36, 17, 36, 17, 24, 19, 24, 43, 37, 40, 37, 40, 30, 8, 30, 34, 37, 40, 37, 40, 25, 23, 25, 45,
  0, 3, 0, 3, 12, 5, 12, 15, 0, 3, 0, 3, 12, 5, 12, 15, 1, 2, 1, 2, 4, 7, 4, 29, 1, 2, 1, 2, 13, 31, 13, 14,
  0, 3, 0, 3, 12, 5, 12, 15, 0, 3, 0, 3, 12, 5, 12, 15, 1, 2, 1, 2, 4, 7, 4, 29, 1, 2, 1, 2, 13, 31, 13, 14,
  36, 39, 36, 39, 24, 41, 24, 27, 36, 39, 36, 39, 24, 41, 24, 27, 16, 42, 16, 42, 6, 20, 6, 10, 16, 42, 16, 42, 28, 35, 28, 44,
  36, 39, 36, 39, 24, 41, 24, 27, 36, 39, 36, 39, 24, 41, 24, 27, 37, 38, 37, 38, 30, 11, 30, 32, 37, 38, 37, 38, 25, 33, 25, 26];
const ENDS = [3, 2, 0, 1]; // horizontal/vertical: нет соседей, только слева (снизу), только справа (сверху), с обеих сторон
// horizontal+vertical: нет соседей по горизонтали — по вертикали (биты: 1 лево-низ, 2 низ, 4 право-низ, 8 право-верх, 16 верх, 32 лево-верх)
const HV2 = [3, 3, 6, 3, 3, 3, 3, 3, 3, 3, 6, 3, 3, 3, 3, 3, 4, 4, 5, 4, 4, 4, 4, 4, 3, 3, 6, 3, 3, 3, 3, 3,
  3, 3, 6, 3, 3, 3, 3, 3, 3, 3, 6, 3, 3, 3, 3, 3, 3, 3, 6, 3, 3, 3, 3, 3, 3, 3, 6, 3, 3, 3, 3, 3];
// vertical+horizontal: (биты: 1 лево, 2 лево-низ, 4 право-низ, 8 право, 16 право-верх, 32 лево-верх)
const VH2 = [3, 6, 3, 3, 3, 6, 3, 3, 4, 5, 4, 4, 3, 6, 3, 3, 3, 6, 3, 3, 3, 6, 3, 3, 3, 6, 3, 3, 3, 6, 3, 3,
  3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3];
type Same = (dx: number, dy: number, dz: number) => boolean;
const add = (a: number[], b: number[]) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
// связи 47-плиточного ctm: биты 2i — сторона i (лево, низ, право, верх), 2i+1 — угол между i и i+1
function ctmBits(D: number[][], same: Same) {
  const s = (v: number[]) => same(v[0], v[1], v[2]); let c = 0;
  for (let i = 0; i < 4; i++) if (s(D[i])) c |= 1 << i * 2;
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if (c >> i * 2 & 1 && c >> j * 2 & 1 && s(add(D[i], D[j]))) c |= 1 << i * 2 + 1; }
  return c;
}
// номер плитки для грани блока (x,y,z) со стороны face; same — соединяется ли с соседом; -1 — оставить исходную текстуру.
// axis — ось блока (бревно: axis=x) для top
export function pick(r: Rule, x: number, y: number, z: number, face: string, same: Same = () => false, axis = 'y') {
  const D = LDRU[face], s = (i: number) => same(D[i][0], D[i][1], D[i][2]);
  switch (r.method) {
    case 'fixed': return 0;
    case 'top': { if (face === (axis === 'x' ? 'east' : axis === 'z' ? 'south' : 'up') || face === (axis === 'x' ? 'west' : axis === 'z' ? 'north' : 'down')) return -1;
      return same(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0) ? 0 : -1; }
    case 'horizontal': case 'vertical': case 'horizontal+vertical': case 'vertical+horizontal': {
      const o = r.method[0] === 'h' ? 0 : 1, c = (s(o) ? 1 : 0) | (s(o + 2) ? 2 : 0);
      if (c || !r.method.includes('+')) return ENDS[c]; // только horizontal+vertical и vertical+horizontal смотрят дальше
      let b = 0; // вторичные связи: другая ось и её углы
      if (o === 0) for (let i = 0; i < 2; i++) { const d = D[i * 2 + 1]; if (same(d[0], d[1], d[2])) { b |= 1 << i * 3 + 1;
        for (let j = 0; j < 2; j++) { const v = add(d, D[((i + j) % 2) * 2]); if (same(v[0], v[1], v[2])) b |= 1 << i * 3 + j * 2; } } }
      else for (let i = 0; i < 2; i++) { const d = D[i * 2]; if (same(d[0], d[1], d[2])) { b |= 1 << i * 3;
        for (let j = 0; j < 2; j++) { const v = add(d, D[((i + j) % 2) * 2 + 1]); if (same(v[0], v[1], v[2])) b |= 1 << (i * 3 + j * 2 + 5) % 6; } } }
      return (o === 0 ? HV2 : VH2)[b];
    }
    case 'ctm': return CTM47[ctmBits(D, same)];
    case 'random': {
      const f = r.sym === 'all' ? 0 : r.sym === 'opposite' ? FI[face] >> 1 : FI[face], h = hash(x, y, z, f);
      if (!r.weights) return h % r.tiles.length;
      const v = h % r.weights[r.weights.length - 1]; return r.weights.findIndex(w => v < w);
    }
  }
  const { w, h } = r; let c = 0, row = 0; // repeat
  if (face === 'up') { c = mod(x, w); row = mod(z, h); }
  else if (face === 'down') { c = mod(x, w); row = mod(-z - 1, h); }
  else {
    row = mod(-y - 1, h); // верх картинки — сверху
    c = face === 'south' ? mod(x, w) : face === 'north' ? mod(-x - 1, w) : face === 'west' ? mod(z, w) : mod(-z - 1, w);
  }
  return row * w + c;
}
// ctm_compact: плитки четвертей (0 — левый верх, 1 — левый низ, 2 — правый низ, 3 — правый верх):
// 0 — без связей, 1 — всё соединено, 2 — по вертикали, 3 — по горизонтали, 4 — внутренний угол
export function compact(face: string, same: Same) {
  const c = ctmBits(LDRU[face], same), out = [0, 0, 0, 0];
  for (let q = 0; q < 4; q++) {
    const a = c >> q * 2 & 1, i2 = (q + 3) % 4, b = c >> i2 * 2 & 1;
    out[q] = a && b ? (c >> i2 * 2 + 1 & 1 ? 1 : 4) : a ? 3 - q % 2 : b ? 2 + q % 2 : 0;
  }
  return out;
}
// overlay: какие плитки слоя на грани. applies(v) — сосед v даёт край (сплошной, из connect*, не такой же);
// sameOv(v) — у соседа тот же слой; open(v) — перед соседом пусто (край видно)
export function overlayTiles(face: string, applies: (v: number[]) => boolean, sameOv: (v: number[]) => boolean, open: (v: number[]) => boolean) {
  const D = LDRU[face], N = { up: [0, 1, 0], down: [0, -1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] }[face];
  // как в Continuity: стороны — [лево, низ, право, верх] → его порядок [0]=лево,[1]=низ,[2]=право,[3]=верх
  const S = [0, 1, 2, 3].map(i => open(add(D[i], N)) ? D[i] : null);
  let a = 0; S.forEach((v, i) => { if (v && applies(v)) a |= 1 << i; });
  const same = (i: number) => !!S[i] && sameOv(S[i]!);
  const corner = (i: number, j: number) => { const v = add(D[i], D[j]); return applies(v) && open(add(v, N)); };
  const out: number[] = [];
  const two = (s0: number, s1: number, i: number, j: number, t: number, tc: number) => { out.push(t); if ((same(s0) || same(s1)) && corner(i, j)) out.push(tc); };
  const one = (s0: number, s1: number, s2: number, i: number, j: number, k: number, t: number, t01: number, t12: number) => {
    let c01: boolean, c12: boolean; if (same(s1)) c01 = c12 = true; else { c01 = same(s0); c12 = same(s2); }
    out.push(t); if (c01 && corner(i, j)) out.push(t01); if (c12 && corner(j, k)) out.push(t12);
  };
  switch (a) {
    case 0b1111: out.push(8); break; case 0b0111: out.push(5); break; case 0b1011: out.push(6); break; case 0b1101: out.push(13); break; case 0b1110: out.push(12); break;
    case 0b0101: out.push(9, 7); break; case 0b1010: out.push(1, 15); break;
    case 0b0011: two(2, 3, 2, 3, 4, 14); break; case 0b0110: two(3, 0, 3, 0, 3, 16); break;
    case 0b1100: two(0, 1, 0, 1, 10, 2); break; case 0b1001: two(1, 2, 1, 2, 11, 0); break;
    case 0b0001: one(1, 2, 3, 1, 2, 3, 9, 0, 14); break; case 0b0010: one(2, 3, 0, 2, 3, 0, 1, 14, 16); break;
    case 0b0100: one(3, 0, 1, 3, 0, 1, 7, 16, 2); break; case 0b1000: one(0, 1, 2, 0, 1, 2, 15, 2, 0); break;
    default: { const s = [0, 1, 2, 3].map(same);
      if ((s[0] || s[1]) && corner(0, 1)) out.push(2); if ((s[1] || s[2]) && corner(1, 2)) out.push(0);
      if ((s[2] || s[3]) && corner(2, 3)) out.push(14); if ((s[3] || s[0]) && corner(3, 0)) out.push(16); }
  }
  return out;
}
