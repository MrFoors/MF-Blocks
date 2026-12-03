// Кисти как в Axiom / WorldPainter: путь пальца → центры отпечатков (волна, молния, река) → клетки.
// Без интерфейса и three.js — проверка: npm test (tests/brush.test.ts).
export type Brush = { id: string, name?: string, shape: 'line' | 'wave' | 'bolt' | 'river', size: number, amp: number, period: number, height: number };
// height: у реки — глубина в центре, у остальных — сколько блоков в высоту
export const PRESETS: Brush[] = [
  { id: 'plain', shape: 'line', size: 1, amp: 0, period: 12, height: 1 },
  { id: 'wave', shape: 'wave', size: 1, amp: 3, period: 12, height: 1 },
  { id: 'bolt', shape: 'bolt', size: 1, amp: 4, period: 6, height: 1 },
  { id: 'river', shape: 'river', size: 5, amp: 2, period: 24, height: 3 },
];
const hash = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// сдвиг вбок от пути на длине s
export function offset(b: Brush, s: number) {
  if (b.shape === 'wave' || b.shape === 'river') return b.amp * Math.sin(2 * Math.PI * s / b.period);
  if (b.shape !== 'bolt') return 0;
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
