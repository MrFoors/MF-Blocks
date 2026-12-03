// Шаблоны мира: рельеф из шума на квадрате N×N с центром в (0,0). Каждый раз — свой вариант (seed).
// Ставится только видимая «кожа»: внутренности холмов никто не видит, а блоков в 3–4 раза меньше (важно для 256×256).
// Края участка — сплошные до низа, чтобы сбоку он смотрелся как кусок мира.

export const KINDS = ['empty', 'grass', 'river', 'desert', 'island', 'mountains', 'forest'] as const;
export type Kind = typeof KINDS[number];
export type Blk = [number, number, number, string]; // x, y, z, имя блока (без minecraft:)

// ─── ШУМ ─────────────────────────────────────────────────────────────────
function hash(x: number, y: number, s: number) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function noise(x: number, y: number, s: number) { // value noise, сглаженный
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, s: number, oct = 4) { let r = 0, a = .5, f = 1, n = 0; for (let i = 0; i < oct; i++) { r += noise(x * f, y * f, s + i * 17) * a; n += a; a *= .5; f *= 2; } return r / n; }

type Col = { h: number, top: string, sub: string, deep: string, water?: number, deco?: string };

function columns(kind: Kind, N: number, seed: number): (x: number, z: number) => Col {
  const W = 3; // уровень воды
  switch (kind) {
    case 'grass': return (x, z) => ({ h: 2 + Math.round(fbm(x / 40, z / 40, seed) * 5), top: 'grass_block', sub: 'dirt', deep: 'stone', deco: deco(x, z, seed, [[.10, 'short_grass'], [.012, 'poppy'], [.012, 'dandelion']]) });
    case 'forest': return (x, z) => ({ h: 2 + Math.round(fbm(x / 35, z / 35, seed) * 6), top: 'grass_block', sub: 'dirt', deep: 'stone', deco: deco(x, z, seed, [[.12, 'short_grass'], [.03, 'fern']]) });
    case 'desert': return (x, z) => {
      const dune = (Math.sin((x + fbm(x / 20, z / 20, seed) * 30) / 6) + 1) / 2;
      return { h: 2 + Math.round(fbm(x / 30, z / 30, seed) * 4 + dune * 2), top: 'sand', sub: 'sand', deep: 'sandstone', deco: deco(x, z, seed, [[.008, 'dead_bush']]) };
    };
    case 'river': {
      const w = 2.5 + N / 64;
      return (x, z) => {
        const c = Math.sin(x / (N / 5)) * N / 7 + (fbm(x / 30, 0, seed + 5) - .5) * N / 5, d = Math.abs(z - c);
        const land = W + 1 + Math.round(fbm(x / 35, z / 35, seed) * 5);
        if (d < w) return { h: W - 2 - Math.round((1 - d / w) * 1.5), top: d < w * .5 ? 'gravel' : 'sand', sub: 'sand', deep: 'stone', water: W };
        if (d < w + 2) return { h: W, top: 'sand', sub: 'sand', deep: 'stone' };
        return { h: land, top: 'grass_block', sub: 'dirt', deep: 'stone', deco: deco(x, z, seed, [[.1, 'short_grass'], [.01, 'blue_orchid'], [.01, 'poppy']]) };
      };
    }
    case 'island': return (x, z) => {
      const r = Math.hypot(x, z) / (N / 2), e = fbm(x / 30, z / 30, seed) * .6 + (1 - r * r) * 1.2 - .75;
      const h = Math.max(0, Math.round(W + e * 9));
      if (h < W) return { h, top: h < W - 1 ? 'gravel' : 'sand', sub: 'sand', deep: 'stone', water: W };
      if (h <= W + 1) return { h, top: 'sand', sub: 'sand', deep: 'sandstone' };
      return { h, top: 'grass_block', sub: 'dirt', deep: 'stone', deco: deco(x, z, seed, [[.1, 'short_grass'], [.01, 'dandelion']]) };
    };
    case 'mountains': {
      const H = Math.min(44, 12 + N / 6);
      return (x, z) => {
        const ridge = 1 - Math.abs(fbm(x / 45, z / 45, seed, 5) * 2 - 1), e = Math.pow(ridge * .7 + fbm(x / 70, z / 70, seed + 3) * .3, 1.8);
        const h = 2 + Math.round(e * H), snow = h > 2 + H * .74;
        return { h, top: snow ? 'snow_block' : 'grass_block', sub: snow ? 'stone' : 'dirt', deep: 'stone', deco: snow ? undefined : deco(x, z, seed, [[.06, 'short_grass']]) };
      };
    }
    default: return () => ({ h: -1, top: '', sub: '', deep: '' });
  }
}
function deco(x: number, z: number, seed: number, list: [number, string][]) { let r = hash(x, z, seed + 99); for (const [p, n] of list) { if (r < p) return n; r -= p; } return undefined; }

export function generate(kind: Kind, N: number, seed: number): Blk[] {
  const out = new Map<string, Blk>(); if (kind === 'empty') return [];
  // ствол важнее всего; листва и цветы — только в пустое место (деревья с соседних клеток могут задеть друг друга листвой)
  const put = (x: number, y: number, z: number, n: string, force = true) => { const k = x + ',' + y + ',' + z; if (force || !out.has(k)) out.set(k, [x, y, z, n]); };
  const col = columns(kind, N, seed), h0 = -N / 2, H = new Map<number, Col>();
  const at = (x: number, z: number) => { const k = (x + 4096) * 8192 + z + 4096; let c = H.get(k); if (!c) H.set(k, c = col(x, z)); return c; };
  for (let x = h0; x < h0 + N; x++) for (let z = h0; z < h0 + N; z++) {
    const c = at(x, z), edge = x === h0 || z === h0 || x === h0 + N - 1 || z === h0 + N - 1;
    if (kind === 'mountains' && c.top === 'grass_block' && Math.max(Math.abs(at(x + 1, z).h - c.h), Math.abs(at(x - 1, z).h - c.h), Math.abs(at(x, z + 1).h - c.h), Math.abs(at(x, z - 1).h - c.h)) >= 3) { c.top = 'stone'; c.sub = 'stone'; c.deco = undefined; } // крутые склоны — голый камень
    // снизу ставим только то, что видно: до самого низкого соседа (а у края — до самого низа)
    let lo = edge ? 0 : Math.min(c.h, at(x + 1, z).h + 1, at(x - 1, z).h + 1, at(x, z + 1).h + 1, at(x, z - 1).h + 1);
    if (c.water != null && !edge) lo = Math.min(lo, c.h); // под водой видно дно
    for (let y = Math.max(0, lo); y <= c.h; y++) put(x, y, z, y === c.h ? c.top : y >= c.h - 2 ? c.sub : c.deep);
    if (c.water != null) for (let y = edge ? c.h + 1 : c.water; y <= c.water; y++) put(x, y, z, 'water'); // вода прозрачная: внутри хватает поверхности, у края — до дна
    else if (c.deco) put(x, c.h + 1, z, c.deco);
    if (kind === 'desert' && c.top === 'sand' && hash(x, z, seed + 7) < .004) for (let y = 1; y <= 1 + Math.floor(hash(x, z, seed + 8) * 3); y++) put(x, c.h + y, z, 'cactus'); // кактусы
  }
  if (kind === 'forest' || kind === 'island') { // деревья: одно на клетку 6×6 с разбросом — не слипаются
    const cell = 6, p = kind === 'forest' ? .6 : .25;
    for (let cx = h0; cx < h0 + N; cx += cell) for (let cz = h0; cz < h0 + N; cz += cell) {
      if (hash(cx, cz, seed + 31) > p) continue;
      const x = cx + 1 + Math.floor(hash(cx, cz, seed + 32) * (cell - 2)), z = cz + 1 + Math.floor(hash(cx, cz, seed + 33) * (cell - 2));
      if (x < h0 + 2 || z < h0 + 2 || x > h0 + N - 3 || z > h0 + N - 3) continue; // листва не вылезает за край
      const c = at(x, z); if (c.top !== 'grass_block') continue;
      tree(put, x, c.h + 1, z, hash(x, z, seed + 34) < .3 ? 'birch' : 'oak', 4 + Math.floor(hash(x, z, seed + 35) * 3), seed);
    }
  }
  return [...out.values()];
}
function tree(put: (x: number, y: number, z: number, n: string, force?: boolean) => void, x: number, y: number, z: number, wood: string, h: number, seed: number) {
  for (let i = 0; i < h; i++) put(x, y + i, z, wood + '_log');
  const top = y + h;
  for (let dy = -2; dy <= 1; dy++) { const r = dy >= 0 ? 1 : 2;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if ((dx === 0 && dz === 0 && dy < 1) || (Math.abs(dx) === r && Math.abs(dz) === r && hash(x + dx, z + dz, seed + dy) < .6)) continue; // углы — через раз, как в игре
      put(x + dx, top + dy, z + dz, wood + '_leaves', false);
    }
  }
}

// миниатюра: карта сверху с тенью от склонов
const COLORS: Record<string, string> = { grass_block: '#6a9f3c', dirt: '#86603f', sand: '#dbcf8f', sandstone: '#d6c78e', gravel: '#857f7c', stone: '#7e7e7e', snow_block: '#f2f6f8', water: '#3f6fd8', oak_leaves: '#3d6b24', birch_leaves: '#5c8a3a', cactus: '#2f7d32' };
export function preview(kind: Kind, N: number, seed: number, px = 96): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d');
  g.fillStyle = '#1e2127'; g.fillRect(0, 0, px, px); if (kind === 'empty') return c;
  const top = new Map<string, [number, string]>();
  for (const [x, y, z, n] of generate(kind, Math.min(N, 128), seed)) { const k = x + ',' + z, t = top.get(k); if (!t || y >= t[0]) top.set(k, [y, n]); } // для превью хватит 128
  const M = Math.min(N, 128), s = px / M, h0 = -M / 2;
  for (const [k, [y, n]] of top) {
    const [x, z] = k.split(',').map(Number), w = top.get((x - 1) + ',' + z)?.[0] ?? y;
    g.fillStyle = COLORS[n] || COLORS[n.replace(/^(short_grass|fern|poppy|dandelion|blue_orchid|dead_bush)$/, 'grass_block')] || '#6a9f3c';
    g.fillRect((x - h0) * s, (z - h0) * s, s + .6, s + .6);
    const sh = Math.max(-1, Math.min(1, (y - w) / 2)); if (sh) { g.fillStyle = sh > 0 ? `rgba(255,255,255,${sh * .25})` : `rgba(0,0,0,${-sh * .3})`; g.fillRect((x - h0) * s, (z - h0) * s, s + .6, s + .6); }
  }
  return c;
}

// самопроверка: node src/terrain.ts
if (typeof process !== 'undefined' && process.argv[1]?.endsWith('terrain.ts')) {
  for (const k of KINDS) for (const N of [32, 256]) {
    const b = generate(k, N, 1), keys = new Set(b.map(([x, y, z]) => x + ',' + y + ',' + z));
    if (keys.size !== b.length) { console.error('FAIL дубли блоков', k, N, b.length - keys.size); process.exit(1); }
    if (b.some(([x, , z]) => x < -N / 2 || x >= N / 2 || z < -N / 2 || z >= N / 2)) { console.error('FAIL блок за краем', k, N); process.exit(1); }
    console.log(k.padEnd(10), String(N).padStart(4), String(b.length).padStart(7), 'блоков');
  }
}
