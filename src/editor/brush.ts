// Кисти как в Axiom / WorldPainter. Без интерфейса и three.js — проверка: npm test (tests/brush.test.ts).
// Режимы: строить / ломать / покрасить поверхность формой; рельеф (поднять, опустить, сгладить, выровнять);
// путь (прямая, волна, молния, река) и штамп из .schem. Кисть ложится по поверхности под пальцем.
export type Mode = 'add' | 'erase' | 'paint' | 'raise' | 'lower' | 'smooth' | 'flatten' | 'path' | 'stamp' | 'biome';
export type Brush = {
  id: string, name?: string, mode: Mode,
  shape: 'sphere' | 'cube' | 'cylinder', size: number, height: number, noise: number, // noise 0…1 — рваный край
  strength: number,                     // рельеф: насколько сильно за один отпечаток (1…10)
  mix: [string, number][],              // смесь блоков [имя, вес]; пусто — блок в руке
  style: 'line' | 'wave' | 'bolt' | 'river', amp: number, period: number, // путь
  stamp: string, rot: boolean, gap: number, // штамп: id из списка штампов, случайный поворот, шаг между штампами
  biome: string, // кисть биомов: какой биом рисует
};
const BASE: Brush = { id: '', mode: 'add', shape: 'sphere', size: 5, height: 3, noise: 0, strength: 3, mix: [], style: 'line', amp: 3, period: 12, stamp: '', rot: true, gap: 8, biome: 'swamp' };
export const PRESETS: Brush[] = [
  { ...BASE, id: 'ball', mode: 'add' },
  { ...BASE, id: 'rock', mode: 'add', size: 7, noise: .6 },
  { ...BASE, id: 'erase', mode: 'erase', size: 5 },
  { ...BASE, id: 'paint', mode: 'paint', size: 7, noise: .3 },
  { ...BASE, id: 'hill', mode: 'raise', size: 11 },
  { ...BASE, id: 'pit', mode: 'lower', size: 11 },
  { ...BASE, id: 'smooth', mode: 'smooth', size: 9 },
  { ...BASE, id: 'flat', mode: 'flatten', size: 9 },
  { ...BASE, id: 'wave', mode: 'path', style: 'wave', size: 1, height: 1 },
  { ...BASE, id: 'bolt', mode: 'path', style: 'bolt', size: 1, height: 1, amp: 4, period: 6 },
  { ...BASE, id: 'river', mode: 'path', style: 'river', size: 5, height: 3, amp: 2, period: 24 },
  { ...BASE, id: 'stamp', mode: 'stamp' },
  { ...BASE, id: 'biome', mode: 'biome', size: 9 }, // кисть биомов: красит клетки 4×4×4 (как в игре), блоки не трогает
];
// кисть из старой версии (shape: line/wave/bolt/river) или неполная — дополняется до нынешней
export function fixBrush(b: any): Brush {
  if (!b || typeof b !== 'object') return { ...PRESETS[0] };
  if (/^(line|wave|bolt|river)$/.test(b.shape)) return { ...BASE, ...b, mode: 'path', style: b.shape, shape: 'sphere' };
  return { ...BASE, ...b, mix: Array.isArray(b.mix) ? b.mix : [] };
}

// ─── ШУМ И ВЫБОР ─────────────────────────────────────────────────────────
const h3 = (x: number, y: number, z: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453; return v - Math.floor(v); };
// плавный шум 0…1 (по ячейкам 3 блока) — край кисти рваный, но не «песок»
export function noise3(x: number, y: number, z: number, seed = 0) {
  x /= 3; y /= 3; z /= 3;
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const L = (a: number, b: number, t: number) => a + (b - a) * t, c = (i: number, j: number, k: number) => h3(xi + i, yi + j, zi + k, seed);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
// случайный блок из смеси по весам; rnd 0…1
export function pick(mix: [string, number][], rnd: number) {
  const sum = mix.reduce((a, m) => a + m[1], 0); let r = rnd * sum;
  for (const [n, w] of mix) if ((r -= w) < 0) return n;
  return mix[mix.length - 1]?.[0];
}

// ─── ФОРМА ───────────────────────────────────────────────────────────────
// клетки формы с центром в (cx,cy,cz): шар, куб, цилиндр (высотой height, от центра вверх и вниз поровну)
export function shapeCells(b: Brush, cx: number, cy: number, cz: number, seed = 0): number[][] {
  const r = b.size / 2, out: number[][] = [], hy = b.shape === 'cylinder' ? b.height / 2 : r, R = Math.ceil(Math.max(r, hy));
  for (let x = -R; x <= R; x++) for (let y = -R; y <= R; y++) for (let z = -R; z <= R; z++) {
    const e = b.noise ? 1 - b.noise * .6 * noise3(cx + x, cy + y, cz + z, seed) : 1; // край «съедается» шумом до 60%
    const ok = b.shape === 'cube' ? Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < r * e
      : b.shape === 'cylinder' ? Math.hypot(x, z) <= r * e && Math.abs(y) < hy
      : Math.hypot(x, y, z) <= r * e;
    if (ok || (x === 0 && y === 0 && z === 0)) out.push([cx + x, cy + y, cz + z]);
  }
  return out;
}

// ─── РЕЛЬЕФ ──────────────────────────────────────────────────────────────
// мир для рельефа: что стоит в клетке, сплошной ли блок, поставить/убрать
export type W = { get(x: number, y: number, z: number): string | undefined, solid(s: string): boolean, set(x: number, y: number, z: number, s: string | null): void };
// поверхность столбика: верхний сплошной блок не выше from (листва и брёвна — не земля); -1 — пусто
export function surface(w: W, x: number, z: number, from: number, low = 0) {
  for (let y = from; y >= low; y--) { const s = w.get(x, y, z); if (s && w.solid(s) && !/leaves|_log|_wood|_stem/.test(s)) return y; }
  return -1;
}
// поднять столбик на 1: сверху — тот же верхний блок (трава остаётся травой), бывший верх — как блок под ним; цветок над ним — едет вверх
export function raise1(w: W, x: number, z: number, top: number) {
  const s = w.get(x, top, z); if (!s) return;
  const plant = w.get(x, top + 1, z), under = w.get(x, top - 1, z);
  if (plant && w.solid(plant)) return; // сверху стоит постройка — не трогаем
  w.set(x, top + 1, z, s); if (under && w.solid(under)) w.set(x, top, z, under);
  if (plant) w.set(x, top + 2, z, plant);
}
// опустить на 1: верхний блок спускается на место нижнего (трава — снова сверху), цветок — за ним
export function lower1(w: W, x: number, z: number, top: number) {
  if (top <= 0) return;
  const s = w.get(x, top, z), plant = w.get(x, top + 1, z);
  if (plant && w.solid(plant)) return;
  if (plant) w.set(x, top + 1, z, null);
  w.set(x, top, z, null); w.set(x, top - 1, z, s);
  if (plant) w.set(x, top, z, plant);
}
// отпечаток рельефа в (cx,cz) у высоты cy; acc — дробные «накопления» по столбикам за штрих (плавный рост, как в WorldPainter)
// target — высота для «выровнять» (где начал вести)
export function terrainStamp(b: Brush, w: W, cx: number, cy: number, cz: number, acc: Map<string, number>, target = cy) {
  const r = Math.max(1, b.size / 2), R = Math.ceil(r), k = b.strength / 10, tops = new Map<string, number>();
  const top = (x: number, z: number) => { const key = x + ',' + z; if (!tops.has(key)) tops.set(key, surface(w, x, z, cy + 24, Math.max(0, cy - 24))); return tops.get(key); };
  for (let x = cx - R; x <= cx + R; x++) for (let z = cz - R; z <= cz + R; z++) {
    const d = Math.hypot(x - cx, z - cz) / r; if (d > 1) continue;
    const f = (1 - d * d) * (1 - d * d), t = top(x, z); if (t < 0) continue; // мягкий край: в центре 1, к краю 0
    let want = 0;
    if (b.mode === 'raise') want = k * 1.5 * f;
    else if (b.mode === 'lower') want = -k * 1.5 * f;
    else { // сгладить — к среднему соседей; выровнять — к высоте начала
      let goal = target;
      if (b.mode === 'smooth') { let s = 0, n = 0; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const v = top(x + i, z + j); if (v >= 0) { s += v; n++; } } goal = s / n; }
      want = Math.max(-1, Math.min(1, (goal - t) * k * f));
    }
    const key = x + ',' + z, a = (acc.get(key) || 0) + want, steps = Math.trunc(a);
    acc.set(key, a - steps);
    for (let i = 0; i < Math.abs(steps); i++) { const cur = surface(w, x, z, t + 3 + Math.abs(steps), 0); steps > 0 ? raise1(w, x, z, cur) : lower1(w, x, z, cur); }
  }
}

// ─── ПУТЬ ────────────────────────────────────────────────────────────────
const hash = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// сдвиг вбок от пути на длине s
export function offset(b: Brush, s: number) {
  if (b.style === 'wave' || b.style === 'river') return b.amp * Math.sin(2 * Math.PI * s / b.period);
  if (b.style !== 'bolt') return 0;
  // молния: ломаная — вершины через полшага, поочерёдно в стороны, каждая на свою случайную долю размаха
  const v = (j: number) => j ? (j % 2 ? 1 : -1) * b.amp * (.35 + .65 * hash(j)) : 0, h = b.period / 2, j = Math.floor(s / h), f = s / h - j;
  return v(j) + (v(j + 1) - v(j)) * f;
}
// путь кисти: кормишь точками пальца (x,z), получаешь центры отпечатков через каждые полблока
export function path(b: Brush) {
  let last: number[] | null = null, s = 0, dx = 0, dz = 0;
  return (x: number, z: number): number[][] => {
    if (!last) { last = [x, z]; return [[x, z]]; }
    const ex = x - last[0], ez = z - last[1], len = Math.hypot(ex, ez); if (len < .25) return [];
    // направление сглажено — дрожание пальца не дёргает волну
    dx = dx * .6 + ex / len * .4; dz = dz * .6 + ez / len * .4; const dl = Math.hypot(dx, dz) || 1, px = -dz / dl, pz = dx / dl;
    const n = Math.ceil(len / .5), out = [];
    for (let i = 1; i <= n; i++) { s += len / n; const o = offset(b, s); out.push([last[0] + ex * i / n + px * o, last[1] + ez * i / n + pz * o]); }
    last = [x, z]; return out;
  };
}
// клетки отпечатка: круг диаметром size; d — доля от центра (0 центр … 1 край), для глубины реки
export function disk(cx: number, cz: number, size: number): number[][] {
  if (size <= 1) return [[Math.round(cx), Math.round(cz), 0]];
  const r = size / 2, out = [];
  for (let x = Math.round(cx - r); x <= Math.round(cx + r); x++) for (let z = Math.round(cz - r); z <= Math.round(cz + r); z++) {
    const d = Math.hypot(x - cx, z - cz); if (d <= r) out.push([x, z, d / r]);
  }
  return out;
}
// глубина реки в клетке: в центре height, к берегу мельче (минимум 1 — берег-ступенька)
export const riverDepth = (b: Brush, d: number) => Math.max(1, Math.round(b.height * (1 - d * d)));
