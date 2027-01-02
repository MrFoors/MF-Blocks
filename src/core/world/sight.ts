// Что видно от камеры (идея — VisGraph и SectionOcclusionGraph игры): клетки 16×8×16, у каждой — какие её грани соединены пустотой.
// Обход от клетки камеры: в соседа можно, если есть просвет от грани, через которую вошли. Луч не поворачивает назад, поэтому идём только от камеры:
// тогда все пути в клетку известны раньше, чем её очередь, и ничего видимого не теряется (в игре направления помнит лишь первый путь — бывают дыры).
import { SLAB } from './world.ts';

export const OPEN = 0x7fff; // все 15 пар граней соединены
// грани: восток, запад, верх, низ, юг, север (как DIRV в render/chunks.ts); пара → бит
const PAIR = Array.from({ length: 6 }, () => new Int32Array(6)); { let b = 0; for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++, b++) PAIR[i][j] = PAIR[j][i] = 1 << b; }
/** ONTO[f·8 + d] — какие соединения выводят в сторону d, если вошли через любую из граней f */
const ONTO = new Int32Array(64 * 8); for (let f = 0; f < 64; f++) for (let d = 0; d < 6; d++) for (let e = 0; e < 6; e++) if (f >> e & 1) ONTO[f * 8 + d] |= PAIR[e][d];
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

/** ПРЯМОЙ ЛУЧ (идея — Sodium, angle occlusion). Чтобы пройти клетку насквозь, скажем, сверху вниз, луч должен идти достаточно круто: иначе он раньше выйдет вбок. a, b, c — на сколько клеток она в стороне от камеры по x, y, z; в клетках размеры сокращаются.
 *  Луч из любой точки клетки камеры сдвигается по b не меньше чем на b − 1, а по a не больше чем на a + 1; при b − 1 > a + 1 насквозь по a он не пройдёт. Видимое не теряется */
const X2 = ~PAIR[0][1], Y2 = ~PAIR[2][3], Z2 = ~PAIR[4][5];
const straight = (a: number, b: number, c: number) => (b > a + 2 || c > a + 2 ? X2 : -1) & (a > b + 2 || c > b + 2 ? Y2 : -1) & (a > c + 2 || b > c + 2 ? Z2 : -1);

/** сетка клеток вокруг загруженных кусков: номера клеток — x/16, y/8, z/16 */
export class Sight {
  private x0 = 0; private y0 = 0; private z0 = 0; private nx = 0; private ny = 0; private nz = 0; private m = new Uint16Array(0); private from = new Uint8Array(0); /** сюда пишет идущий обход; дошёл до конца — меняются местами */ private next = new Uint8Array(0); private h = 0; private t = 0; private c = [0, 0, 0]; /** обход ещё идёт */ busy = false; private q = new Int32Array(0);
  /** клетка, из которой смотрели; −1 — карта с тех пор другая */ private eye = -1;
  /** границы — клетками, включительно; ложь — слишком велика, видно всё */
  size(a: number[], b: number[]) {
    [this.x0, this.y0, this.z0] = a; this.nx = b[0] - a[0] + 1; this.ny = b[1] - a[1] + 1; this.nz = b[2] - a[2] + 1; const n = this.nx * this.ny * this.nz; if (n > 2e6) return false;
    if (this.m.length < n) { this.m = new Uint16Array(n); this.from = new Uint8Array(n); this.next = new Uint8Array(n); this.q = new Int32Array(n); } this.m.fill(OPEN, 0, n); this.from.fill(0, 0, n); this.eye = -1; this.busy = false; return true;
  }
  private at(x: number, y: number, z: number) { return ((y - this.y0) * this.nz + z - this.z0) * this.nx + x - this.x0; }
  set(x: number, y: number, z: number, links: number) { const i = this.at(x, y, z); if (this.m[i] !== links) { this.m[i] = links; this.eye = -1; } }
  sees(x: number, y: number, z: number) { return this.from[this.at(x, y, z)] !== 0; }
  /** какие из клеток куска видны сами или рядом с видимой (по шести сторонам; клетки — не у края сетки): номер — y · 16 + z · 4 + x, X и Z — угол куска. keep — нужны и так. Одним циклом: спящих клеток десятки тысяч, и смотрим их при каждом обходе */
  around(X: number, Z: number, cells: Iterable<number>, keep: ((q: number) => boolean) | null): number[] {
    const { from, nx } = this, L = nx * this.nz, at = this.at(X, 0, Z), out: number[] = [];
    for (const q of cells) { const i = at + (q >> 4) * L + (q >> 2 & 3) * nx + (q & 3); if (from[i] | from[i - 1] | from[i + 1] | from[i - nx] | from[i + nx] | from[i - L] | from[i + L] || keep?.(q)) out.push(q); } return out;
  }
  /** видна ли хоть одна клетка коробки (числа — клетками, включительно); за краем сетки пусто — видно */
  seesBox(a: number[], b: number[]) {
    const { x0, y0, z0, nx, ny, nz } = this;
    for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) for (let x = a[0]; x <= b[0]; x++) if (x < x0 || y < y0 || z < z0 || x >= x0 + nx || y >= y0 + ny || z >= z0 + nz || this.sees(x, y, z)) return true; return false;
  }
  /** ЛУЧ НАЗАД (как в игре, SectionOcclusionGraph: от дальней клетки к камере, и на пути должны быть только увиденные). Обход идёт по клеткам коленами, а луч — прямой: пещера, до которой можно дойти змейкой, глазу не видна.
   *  У игры луч один и только дальше 60 блоков; у нас — от каждого из восьми углов, хватит одного дошедшего. Всё ближнее к этому времени уже решено: обход идёт только от камеры */
  private ray(X: number, Y: number, Z: number, cx: number, cy: number, cz: number) {
    const { nx, nz, next: from } = this, n = Math.max(Math.abs(X - cx), Math.abs(Y - cy), Math.abs(Z - cz)); if (n < 3) return true; // рядом — без луча
    for (let c = 0; c < 8; c++) { let x = X + (c & 1 ? .95 : .05), y = Y + (c & 2 ? .05 : .95), z = Z + (c & 4 ? .95 : .05), k = 1; const a = (cx + .5 - x) / n, b = (cy + .5 - y) / n, d = (cz + .5 - z) / n;
      for (; k < n - 1; k++) { x += a; y += b; z += d; if (!from[((y | 0) * nz + (z | 0)) * nx + (x | 0)]) break; } if (k >= n - 1) return true; }
    return false;
  }
  /** камера — в клетке (x, y, z); снаружи сетки — у её края. Ни карта, ни клетка не сменились — ответ прежний, обход не нужен */
  look(x: number, y: number, z: number): boolean { if (!this.begin(x, y, z)) return false; this.step(Infinity); return true; }
  /** то же порциями (step), чтобы кадр не ждал: до конца обхода видимым остаётся прежнее. false — ответ уже есть */
  begin(x: number, y: number, z: number): boolean {
    const { nx, ny, nz, next, q } = this, cl = (v: number, l: number) => Math.max(0, Math.min(l - 1, v)), c = this.c = [cl(x - this.x0, nx), cl(y - this.y0, ny), cl(z - this.z0, nz)];
    const s = (c[1] * nz + c[2]) * nx + c[0]; if (s === this.eye) return this.busy; this.eye = s; next.fill(0, 0, nx * ny * nz); q[0] = s; next[s] = 128; this.h = 0; this.t = 1; return this.busy = true; // из своей клетки — во все стороны
  }
  /** ещё не больше most клеток; true — обход кончился */
  step(most: number): boolean {
    const { nx, ny, nz, m, next: from, q, c: [cx, cy, cz] } = this, L = nx * nz, end = this.h + most; let { h, t } = this;
    while (h < t && h < end) { const i = q[h++], f = from[i], Y = i / L | 0, r = i - Y * L, Z = r / nx | 0, X = r - Z * nx, k = m[i] & (straight(Math.abs(X - cx), Math.abs(Y - cy), Math.abs(Z - cz)));
      if (!this.ray(X, Y, Z, cx, cy, cz)) { from[i] = 0; continue; }
      const all = f > 127, o = (f & 63) * 8; // вошли через d — у соседа это обратная грань. Без вызовов функций: обход — при каждом переходе камеры и каждом новом куске
      if (X >= cx && X < nx - 1 && (all || k & ONTO[o])) { const j = i + 1; if (!from[j]) q[t++] = j; from[j] |= 2; } if (X <= cx && X && (all || k & ONTO[o + 1])) { const j = i - 1; if (!from[j]) q[t++] = j; from[j] |= 1; }
      if (Y >= cy && Y < ny - 1 && (all || k & ONTO[o + 2])) { const j = i + L; if (!from[j]) q[t++] = j; from[j] |= 8; } if (Y <= cy && Y && (all || k & ONTO[o + 3])) { const j = i - L; if (!from[j]) q[t++] = j; from[j] |= 4; }
      if (Z >= cz && Z < nz - 1 && (all || k & ONTO[o + 4])) { const j = i + nx; if (!from[j]) q[t++] = j; from[j] |= 32; } if (Z <= cz && Z && (all || k & ONTO[o + 5])) { const j = i - nx; if (!from[j]) q[t++] = j; from[j] |= 16; } }
    this.h = h; this.t = t; if (h < t) return false; this.next = this.from; this.from = from; return !(this.busy = false);
  }
}
