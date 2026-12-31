// Своя пышная листва: где стоят плоскости (картинка и материал — lush.ts). Без three.js — нужно и потоку сборки (mesh.ts)
export const h32 = (x: number, y: number, z: number) => { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = Math.imul(h ^ h >>> 13, 1274126177); return (h ^ h >>> 16) >>> 0; };
/** бахрома торчит на полблока. Картинка куста — 2×2 блока: восемь полосок 1×½ (два столбца, четыре ряда). Последние две — со свисающими прядями, только снизу */
export const DEEP = .5, STRIPS = 8, HANG = 6;
const ACROSS = [[2, 1], [0, 2], [0, 1]]; // оси вдоль грани: для ±x, ±y, ±z
const TURN = [Math.PI / 4, Math.PI / 8, -Math.PI / 8];

const quad = { mat: null as any, p: new Array<number>(12), u: new Array<number>(8), n: [0, 0, 0], d: 0, /** вторая плоскость грани: видна только вблизи (thin.ts, LUSH_BOTH) */ spare: false };
/** На каждой грани, что наружу, — две полоски листьев крест-накрест, стоят на ней ребром и торчат на полблока (раскладка — как в BushyLeaves из Vanilla Tweaks).
 *  open — какие грани блока наружу (1 << 0…5: +x −x +y −y +z −z). busy — у стороны d что-то стоит (снег, люк, плита): туда листья не растут. put получает каждую (одна и та же запись — сразу разложить) */
export function lush(mat: any, x: number, y: number, z: number, open: number, busy: (d: number) => unknown, put: (q: typeof quad) => void) {
  const h = h32(x, y, z); quad.mat = mat;
  for (let d = 0; d < 6; d++) {
    if (!(open >> d & 1) || busy(d)) continue; quad.d = d;
    const g = h32(h, d, 5), n = d >> 1, s = d & 1 ? -1 : 1, [a, b] = ACROSS[n], turn = TURN[g % 3];
    for (let k = 0; k < 2; k++) {
      const t = turn + k * Math.PI / 2, c = Math.cos(t), e = Math.sin(t), half = .49 / Math.max(Math.abs(c), Math.abs(e)); // до края блока, но не за него: по углам шейдер узнаёт блок (texarr.ts, thinLush)
      const r = g >>> 4 + k * 8, strip = d === 3 && (r & 3) === 0 ? HANG + (r >> 2 & 1) : (r >> 2) % HANG, flip = r >> 7 & 1;
      for (let v = 0; v < 4; v++) {
        const w = v === 0 || v === 3 ? -1 : 1, tip = v > 1 ? 1 : 0, i = v * 3;
        quad.p[i + n] = s * (.5 + tip * DEEP); quad.p[i + a] = c * w * half; quad.p[i + b] = e * w * half;
        quad.u[v * 2] = ((strip & 1) + (w > 0 !== !!flip ? 1 : 0)) / 2; quad.u[v * 2 + 1] = ((strip >> 1) + tip) / 4;
      }
      quad.n[n] = 0; quad.n[a] = -e; quad.n[b] = c; quad.spare = k === 1; put(quad);
    }
  }
}
