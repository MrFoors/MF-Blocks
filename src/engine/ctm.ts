// OptiFine CTM («соединённые текстуры») из ресурспака: optifine/ctm/**/*.properties.
// random (случайный вариант на каждый блок), repeat (большая картинка на W×H блоков), fixed (одна плитка),
// horizontal / vertical (полоса из одинаковых соседей: 4 плитки), ctm (соединённое стекло и т.п.: 47 плиток — как в OptiFine/Continuity)
// Без three и DOM — разбор и выбор плитки проверяются тестом (tests/ctm.test.ts).

export type Rule = {
  method: 'random' | 'repeat' | 'fixed' | 'horizontal' | 'vertical' | 'ctm',
  tiles: string[],              // '<default>' — исходная текстура; 'optifine/…' — от assets/minecraft; иначе — от textures/
  w: number, h: number,         // repeat: размер картинки в блоках
  faces: Set<string> | null,    // на каких гранях (null — на всех)
  tex: Set<string> | null,      // matchTiles: 'block/grass_block_top'
  blocks: { name: string, props: Record<string, string> }[] | null, // matchBlocks
  sym: string,                  // random: none | opposite | all
};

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
  const NEED = { random: 1, repeat: 1, fixed: 1, horizontal: 4, vertical: 4, ctm: 47 };
  if (!NEED[p.method]) return null;
  const tiles: string[] = [];
  for (const tok of (p.tiles || '').split(/\s+/).filter(Boolean)) {
    const r = /^(\d+)-(\d+)$/.exec(tok);
    if (r) for (let i = +r[1]; i <= +r[2]; i++) tiles.push(tilePath(String(i), dir));
    else tiles.push(tilePath(tok, dir));
  }
  if (!tiles.length) return null;
  const w = +p.width || 1, h = +p.height || 1;
  if (tiles.length < (p.method === 'repeat' ? w * h : NEED[p.method])) return null;
  const faces = p.faces ? new Set(p.faces.split(/\s+/).flatMap(f => FACE_SETS[f] || [])) : null;
  const tex = p.matchTiles ? new Set(p.matchTiles.split(/\s+/).filter(Boolean).map(t => texName(t, dir))) : null;
  const blocks = p.matchBlocks ? p.matchBlocks.split(/\s+/).filter(Boolean).map(b => {
    const parts = b.replace(/^minecraft:/, '').split(':'), props: Record<string, string> = {};
    for (const kv of parts.slice(1)) { const [k, v] = kv.split('='); if (v !== undefined) props[k] = v; }
    return { name: parts[0], props };
  }) : null;
  if (!tex && !blocks) return null;
  return { method: p.method as Rule['method'], tiles, w, h, faces, tex, blocks, sym: p.symmetry || 'none' };
}

// подходит ли правило: текстура грани, блок с его свойствами, сторона грани в мире
export function matches(r: Rule, tex: string, name: string, props: Record<string, string>, face: string) {
  if (r.faces && !r.faces.has(face)) return false;
  if (r.tex && !r.tex.has(tex)) return false;
  if (r.blocks && !r.blocks.some(b => b.name === name && Object.entries(b.props).every(([k, v]) => v.split(',').includes(String(props[k]))))) return false;
  return true;
}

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
// номер плитки для грани блока (x,y,z) со стороны face; same(dx,dy,dz) — соединяется ли с соседом (такой же блок)
export function pick(r: Rule, x: number, y: number, z: number, face: string, same: (dx: number, dy: number, dz: number) => boolean = () => false) {
  if (r.method === 'fixed') return 0;
  if (r.method === 'horizontal' || r.method === 'vertical' || r.method === 'ctm') {
    const D = LDRU[face], s = (i: number) => same(D[i][0], D[i][1], D[i][2]);
    if (r.method !== 'ctm') { const o = r.method === 'horizontal' ? 0 : 1; return ENDS[(s(o) ? 1 : 0) | (s(o + 2) ? 2 : 0)]; }
    let c = 0;
    for (let i = 0; i < 4; i++) if (s(i)) c |= 1 << i * 2;
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if (c >> i * 2 & 1 && c >> j * 2 & 1 && same(D[i][0] + D[j][0], D[i][1] + D[j][1], D[i][2] + D[j][2])) c |= 1 << i * 2 + 1; }
    return CTM47[c];
  }
  if (r.method === 'random') {
    const f = r.sym === 'all' ? 0 : r.sym === 'opposite' ? FI[face] >> 1 : FI[face];
    return hash(x, y, z, f) % r.tiles.length;
  }
  const { w, h } = r; let c = 0, row = 0;
  if (face === 'up') { c = mod(x, w); row = mod(z, h); }
  else if (face === 'down') { c = mod(x, w); row = mod(-z - 1, h); }
  else {
    row = mod(-y - 1, h); // верх картинки — сверху
    c = face === 'south' ? mod(x, w) : face === 'north' ? mod(-x - 1, w) : face === 'west' ? mod(z, w) : mod(-z - 1, w);
  }
  return row * w + c;
}
