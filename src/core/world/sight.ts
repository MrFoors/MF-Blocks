// Что видно от камеры (идея — VisGraph и SectionOcclusionGraph игры): клетки 16×8×16, у каждой — какие её грани соединены пустотой.
// Обход от клетки камеры: в соседа можно, если есть просвет от грани, через которую вошли. Луч не поворачивает назад, поэтому идём только от камеры:
// тогда все пути в клетку известны раньше, чем её очередь, и ничего видимого не теряется (в игре направления помнит лишь первый путь — бывают дыры).
import { SLAB } from './world.ts';

export const OPEN = 0x7fff; // все 15 пар граней соединены
// грани: восток, запад, верх, низ, юг, север (как DIRV в render/chunks.ts); пара → бит
const PAIR = Array.from({ length: 6 }, () => new Int32Array(6)); { let b = 0; for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++, b++) PAIR[i][j] = PAIR[j][i] = 1 << b; }
const N = 16 * 16 * SLAB, seen = new Uint8Array(N), stack = new Int32Array(N);
/** какие грани клетки видны друг из друга: deaf[y·256 + z·16 + x] = 1 — глухой блок; n — сколько глухих */
export function links(deaf: Uint8Array, n: number): number {
  if (n < 128) return OPEN; if (n === N) return 0; // меньше стены поперёк клетки — не перекроет (в игре — меньше 256 на 16³)
  let out = 0; seen.set(deaf);
  for (let s = 0; s < N; s++) {
    if (seen[s]) continue; const sx = s & 15, sz = s >> 4 & 15, sy = s >> 8; if (sx && sx < 15 && sz && sz < 15 && sy && sy < SLAB - 1) continue; // начинаем только с края
    let top = 0, f = 0; stack[top++] = s; seen[s] = 1;
    while (top) { const i = stack[--top], x = i & 15, z = i >> 4 & 15, y = i >> 8;
      if (x === 15) f |= 1; else if (!seen[i + 1]) { seen[i + 1] = 1; stack[top++] = i + 1; } if (!x) f |= 2; else if (!seen[i - 1]) { seen[i - 1] = 1; stack[top++] = i - 1; }
      if (y === SLAB - 1) f |= 4; else if (!seen[i + 256]) { seen[i + 256] = 1; stack[top++] = i + 256; } if (!y) f |= 8; else if (!seen[i - 256]) { seen[i - 256] = 1; stack[top++] = i - 256; }
      if (z === 15) f |= 16; else if (!seen[i + 16]) { seen[i + 16] = 1; stack[top++] = i + 16; } if (!z) f |= 32; else if (!seen[i - 16]) { seen[i - 16] = 1; stack[top++] = i - 16; } }
    for (let a = 0; a < 6; a++) if (f >> a & 1) for (let b = a + 1; b < 6; b++) if (f >> b & 1) out |= PAIR[a][b];
    if (out === OPEN) return out;
  }
  return out;
}

/** сетка клеток вокруг загруженных кусков: номера клеток — x/16, y/8, z/16 */
export class Sight {
  private x0 = 0; private y0 = 0; private z0 = 0; private nx = 0; private ny = 0; private nz = 0; private m = new Uint16Array(0); private from = new Uint8Array(0); private q = new Int32Array(0);
  /** границы — клетками, включительно; ложь — слишком велика, видно всё */
  size(a: number[], b: number[]) {
    [this.x0, this.y0, this.z0] = a; this.nx = b[0] - a[0] + 1; this.ny = b[1] - a[1] + 1; this.nz = b[2] - a[2] + 1; const n = this.nx * this.ny * this.nz; if (n > 2e6) return false;
    if (this.m.length < n) { this.m = new Uint16Array(n); this.from = new Uint8Array(n); this.q = new Int32Array(n); } this.m.fill(OPEN, 0, n); return true;
  }
  private at(x: number, y: number, z: number) { return ((y - this.y0) * this.nz + z - this.z0) * this.nx + x - this.x0; }
  set(x: number, y: number, z: number, links: number) { this.m[this.at(x, y, z)] = links; }
  sees(x: number, y: number, z: number) { return this.from[this.at(x, y, z)] !== 0; }
  /** видна ли хоть одна клетка коробки (числа — клетками, включительно); за краем сетки пусто — видно */
  seesBox(a: number[], b: number[]) {
    const { x0, y0, z0, nx, ny, nz } = this;
    for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) for (let x = a[0]; x <= b[0]; x++) if (x < x0 || y < y0 || z < z0 || x >= x0 + nx || y >= y0 + ny || z >= z0 + nz || this.sees(x, y, z)) return true; return false;
  }
  /** камера — в клетке (x, y, z); снаружи сетки — у её края */
  look(x: number, y: number, z: number) {
    const { nx, ny, nz, m, from, q } = this, n = nx * ny * nz, cl = (v: number, l: number) => Math.max(0, Math.min(l - 1, v)), cx = cl(x - this.x0, nx), cy = cl(y - this.y0, ny), cz = cl(z - this.z0, nz), L = nx * nz;
    from.fill(0, 0, n); let h = 0, t = 0; const s = (cy * nz + cz) * nx + cx; q[t++] = s; from[s] = 128; // из своей клетки — во все стороны
    while (h < t) { const i = q[h++], f = from[i], k = m[i], X = i % nx, Y = Math.floor(i / L), Z = Math.floor(i / nx) % nz;
      const go = (d: number, j: number) => { if (f < 128) { let ok = false; for (let e = 0; e < 6; e++) if (f >> e & 1 && k & PAIR[e][d]) { ok = true; break; } if (!ok) return; } if (!from[j]) q[t++] = j; from[j] |= 1 << (d ^ 1); }; // вошли через d — у соседа это обратная грань
      if (X >= cx && X < nx - 1) go(0, i + 1); if (X <= cx && X) go(1, i - 1); if (Y >= cy && Y < ny - 1) go(2, i + L); if (Y <= cy && Y) go(3, i - L); if (Z >= cz && Z < nz - 1) go(4, i + nx); if (Z <= cz && Z) go(5, i - nx); }
    return t;
  }
}
