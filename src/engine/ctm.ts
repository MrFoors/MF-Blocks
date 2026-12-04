// OptiFine CTM («соединённые текстуры») из ресурспака: optifine/ctm/**/*.properties.
// Этап 1 — method=random (случайный вариант на каждый блок) и method=repeat (большая картинка на W×H блоков).
// Без three и DOM — разбор и выбор плитки проверяются тестом (tests/ctm.test.ts).

export type Rule = {
  method: 'random' | 'repeat',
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
const texName = (t: string) => { t = t.replace(/^minecraft:/, '').replace(/\.png$/, ''); return t.includes('/') ? t : 'block/' + t; };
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
  if (p.method !== 'random' && p.method !== 'repeat') return null;
  const tiles: string[] = [];
  for (const tok of (p.tiles || '').split(/\s+/).filter(Boolean)) {
    const r = /^(\d+)-(\d+)$/.exec(tok);
    if (r) for (let i = +r[1]; i <= +r[2]; i++) tiles.push(tilePath(String(i), dir));
    else tiles.push(tilePath(tok, dir));
  }
  if (!tiles.length) return null;
  const w = +p.width || 1, h = +p.height || 1;
  if (p.method === 'repeat' && tiles.length < w * h) return null;
  const faces = p.faces ? new Set(p.faces.split(/\s+/).flatMap(f => FACE_SETS[f] || [])) : null;
  const tex = p.matchTiles ? new Set(p.matchTiles.split(/\s+/).filter(Boolean).map(texName)) : null;
  const blocks = p.matchBlocks ? p.matchBlocks.split(/\s+/).filter(Boolean).map(b => {
    const parts = b.replace(/^minecraft:/, '').split(':'), props: Record<string, string> = {};
    for (const kv of parts.slice(1)) { const [k, v] = kv.split('='); if (v !== undefined) props[k] = v; }
    return { name: parts[0], props };
  }) : null;
  if (!tex && !blocks) return null;
  return { method: p.method, tiles, w, h, faces, tex, blocks, sym: p.symmetry || 'none' };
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
// номер плитки для грани блока (x,y,z) со стороны face
export function pick(r: Rule, x: number, y: number, z: number, face: string) {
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
