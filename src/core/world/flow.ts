// Форма жидкости: высота углов и направление течения (общее для ядра и картинки; без других модулей — нужно и потоку сборки)
const DIRS: [string, number, number][] = [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]]; // порядок как Direction.Plane.HORIZONTAL

// ─── ВЫСОТА И ТЕЧЕНИЕ (LiquidBlockRenderer, FlowingFluid.getFlow) ──────────────────────
// h(x,y,z) для своей жидкости: 1 — над клеткой та же жидкость, иначе количество/9; нет жидкости: 0 — пусто, −1 — твёрдое
/** высоты углов поверхности [северо-запад, северо-восток, юго-запад, юго-восток], 0…1 от низа клетки */
export function corners(h: (x: number, y: number, z: number) => number, x: number, y: number, z: number): number[] {
  const self = h(x, y, z); if (self >= 1) return [1, 1, 1, 1];
  const n = h(x, y, z - 1), s = h(x, y, z + 1), e = h(x + 1, y, z), w = h(x - 1, y, z);
  const avg = (a: number, b: number, dx: number, dz: number) => {
    if (a >= 1 || b >= 1) return 1;
    let sum = 0, wt = 0; const add = (v: number) => { if (v >= .8) { sum += v * 10; wt += 10; } else if (v >= 0) { sum += v; wt++; } };
    if (a > 0 || b > 0) { const d = h(x + dx, y, z + dz); if (d >= 1) return 1; add(d); }
    add(self); add(a); add(b);
    return wt ? sum / wt : 0;
  };
  return [avg(n, w, -1, -1), avg(n, e, 1, -1), avg(s, w, -1, 1), avg(s, e, 1, 1)];
}
/** направление течения (единичное [x, y, z] или нули). own(x,y,z): своя жидкость — количество/9, нет жидкости — 0, другая — −1;
 *  blocks — твёрдое (сквозь не течёт); fall — падающая (у стены тянет вниз) */
export function flowVec(own: (x: number, y: number, z: number) => number, blocks: (x: number, y: number, z: number) => boolean, x: number, y: number, z: number, fall: boolean): number[] {
  const me = own(x, y, z); let vx = 0, vz = 0;
  for (const [, dx, dz] of DIRS) {
    const X = x + dx, Z = z + dz; let f = own(X, y, Z), d = 0; if (f < 0) continue;
    if (f === 0) { if (!blocks(X, y, Z)) { const b = own(X, y - 1, Z); if (b > 0) d = me - (b - .8888889); } }
    else d = me - f;
    if (d !== 0) { vx += dx * d; vz += dz * d; }
  }
  let v = [vx, 0, vz];
  if (fall) for (const [, dx, dz] of DIRS) if (blocks(x + dx, y, z + dz) || blocks(x + dx, y + 1, z + dz)) { const l = Math.hypot(vx, vz); v = l ? [vx / l, -6, vz / l] : [0, -6, 0]; break; }
  const l = Math.hypot(v[0], v[1], v[2]); return l ? v.map(c => c / l) : [0, 0, 0];
}
