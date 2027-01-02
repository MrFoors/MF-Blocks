// Заденет ли коробка блок — вопрос «да или нет» для пути и дальнего прыжка: их задают тысячами за один тик. Ответ тот же, что у списка коробок (boxesNear), но без самого списка и до первого касания
import { info } from '../../world/game.ts';
import { MOVING, type Get } from '../base.ts';

const EPS = 1e-7, NONE: number[][] = [];
/** коробки блока в клетке, в координатах мира */
const shapeAt = (get: Get, minY: number, x: number, y: number, z: number): number[][] => {
  if (y < minY) return MOVING.floor ? [[x, y, z, x + 1, y + 1, z + 1]] : []; const m = MOVING.at?.(x, y, z); if (m) return m.map(b => [x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]]);
  const s = get(x, y, z), c = s ? info(s)?.collision : null; return c?.length ? c.map(b => [x + .5 + b[0], y + .5 + b[1], z + .5 + b[2], x + .5 + b[3], y + .5 + b[4], z + .5 + b[5]]) : NONE;
};
const hit = (l: number[][], a: number[]) => { for (let i = 0; i < l.length; i++) { const b = l[i]; if (b[0] < a[3] - EPS && b[3] > a[0] + EPS && b[1] < a[4] - EPS && b[4] > a[1] + EPS && b[2] < a[5] - EPS && b[5] > a[2] + EPS) return true; } return false; };
/** коробка a задевает блоки. Форма бывает шире клетки (забор выше на полблока, рука поршня) — смотрим и соседние */
export function bumps(get: Get, minY: number, a: number[]): boolean {
  const X = Math.floor(a[3]) + 1, Y = Math.floor(a[4]) + 1, Z = Math.floor(a[5]) + 1;
  for (let x = Math.floor(a[0]) - 1; x <= X; x++) for (let y = Math.floor(a[1]) - 1; y <= Y; y++) for (let z = Math.floor(a[2]) - 1; z <= Z; z++) if (hit(shapeAt(get, minY, x, y, z), a)) return true;
  return false;
}
/** То же, когда спрашивают много раз подряд, а мир стоит. У каждой клетки 32×32×32 вокруг (cx, cy, cz) — всё, что в неё заходит, своё и соседей: смотреть остаётся только клетки, которых касается коробка (было 64–80 на вопрос) */
const OWN: number[][][] = new Array(32768).fill(NONE), ALL: number[][][] = new Array(32768).fill(NONE), OWN_OF = new Uint32Array(32768), ALL_OF = new Uint32Array(32768); let turn = 0; // таблицы одни на всех, у каждого выбора свой номер (как Known в path.ts): заводить их заново — полмегабайта на каждый ход лягушки
export class Shapes {
  private n = ++turn; private get: Get; private minY: number; private x0: number; private y0: number; private z0: number;
  constructor(get: Get, minY: number, cx: number, cy: number, cz: number) { this.get = get; this.minY = minY; this.x0 = cx - 16; this.y0 = cy - 16; this.z0 = cz - 16; }
  private at(x: number, y: number, z: number) { const X = x - this.x0, Y = y - this.y0, Z = z - this.z0; if ((X | Y | Z) & ~31) return shapeAt(this.get, this.minY, x, y, z); const i = X << 10 | Z << 5 | Y; if (OWN_OF[i] === this.n) return OWN[i]; OWN_OF[i] = this.n; return OWN[i] = shapeAt(this.get, this.minY, x, y, z); }
  private into(x: number, y: number, z: number) {
    let out = NONE; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const b of this.at(x + i, y + j, z + k)) if (b[0] < x + 1 && b[3] > x && b[1] < y + 1 && b[4] > y && b[2] < z + 1 && b[5] > z) { if (out === NONE) out = []; out.push(b); } return out;
  }
  hit(a: number[]): boolean {
    const x0 = Math.floor(a[0]), y0 = Math.floor(a[1]), z0 = Math.floor(a[2]), X = Math.floor(a[3]), Y = Math.floor(a[4]), Z = Math.floor(a[5]);
    if (x0 < this.x0 || y0 < this.y0 || z0 < this.z0 || X > this.x0 + 31 || Y > this.y0 + 31 || Z > this.z0 + 31) return bumps(this.get, this.minY, a);
    for (let x = x0; x <= X; x++) for (let z = z0; z <= Z; z++) for (let y = y0; y <= Y; y++) { const i = x - this.x0 << 10 | z - this.z0 << 5 | y - this.y0; if (ALL_OF[i] !== this.n) { ALL[i] = this.into(x, y, z); ALL_OF[i] = this.n; } if (hit(ALL[i], a)) return true; }
    return false;
  }
}
