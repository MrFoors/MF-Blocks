// Холодно ли в клетке (Biome.getTemperature, coldEnoughToSnow): выше 80 холодает с высотой, в замёрзшем океане есть тёплые пятна. Шумы — свои, от числа мира не зависят
import { GameRandom } from '../random.ts';

const f = Math.fround, R3 = Math.sqrt(3), F2 = .5 * (R3 - 1), G2 = (3 - R3) / 6, GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0], GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1];
/** симплекс-шум на плоскости (SimplexNoise без сдвига) */
class Simplex {
  private p = Uint8Array.from({ length: 256 }, (_, i) => i);
  constructor(r: GameRandom) { const { p } = this; r.double(); r.double(); r.double(); for (let i = 0; i < 256; i++) { const o = r.int(256 - i) + i, t = p[i]; p[i] = p[o]; p[o] = t; } }
  at(x: number, y: number) {
    const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s), t = (i + j) * G2, a = x - (i - t), b = y - (j - t), u = a > b ? 1 : 0, w = 1 - u, { p } = this;
    const n = (di: number, dj: number, x: number, y: number) => { let q = .5 - x * x - y * y; if (q < 0) return 0; const g = p[(i & 255) + di + p[(j & 255) + dj & 255] & 255] % 12; q *= q; return q * q * (GX[g] * x + GY[g] * y); };
    return f(70 * (n(0, 0, a, b) + n(u, w, a - u + G2, b - w + G2) + n(1, 1, a - 1 + 2 * G2, b - 1 + 2 * G2)));
  }
}
const HIGH = new Simplex(new GameRandom(1234n)), PATCH = new Simplex(new GameRandom(2345n)), r = new GameRandom(3456n), WIDE = [1, .5, .25].map((k, i) => [new Simplex(r), k, f([.14285715, .2857143, .5714286][i])] as const);
/** пятна BIOME_INFO_NOISE: ими же пестрит трава болота */ export const patch = (x: number, z: number) => PATCH.at(x, z);
/** t — температура биома, patches — «замёрзший» биом с тёплыми пятнами */
export function warmth(t: number, patches: boolean, x: number, y: number, z: number, sea = 63) {
  t = f(t); if (patches) { let v = 0; for (const [n, k, a] of WIDE) v = f(v + f(a * n.at(x * .05 * k, z * .05 * k))); if (f(v * 7) + PATCH.at(x * .2, z * .2) < .3 && PATCH.at(x * .09, z * .09) < .8) t = f(.2); }
  const snow = sea + 17; if (y <= snow) return t; const v = f(HIGH.at(f(x / 8), f(z / 8)) * 8); return f(t - f(f(f(f(v + y) - snow) * f(.05)) / 40));
}
/** хватает ли холода для снега и льда */
export const cold = (t: number, patches: boolean, x: number, y: number, z: number, sea?: number) => warmth(t, patches, x, y, z, sea) < f(.15);
