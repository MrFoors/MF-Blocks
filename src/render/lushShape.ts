// Своя пышная листва: где лежат плоскости (картинка и материал — lush.ts). Без three.js — нужно и потоку сборки (mesh.ts)
export const SIDE = 2; // плоскость в блоках: точки картинки — того же размера, что у самой листвы
export const h32 = (x: number, y: number, z: number) => { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = Math.imul(h ^ h >>> 13, 1274126177); return (h ^ h >>> 16) >>> 0; };

const quad = { mat: null as any, p: new Array<number>(12), u: [0, 1, 0, 0, 1, 0, 1, 1], n: [0, 1, 0], d: 0 };
/** плоскости на открытых гранях блока x, y, z: open — какие открыты (1 << 0…5: +x −x +y −y +z −z); put получает каждую (одна и та же запись — сразу разложить) */
export function lush(mat: any, x: number, y: number, z: number, open: number, /** у стороны d со стороны e что-то стоит (снег, люк): отодвинуть, чтобы край не торчал сквозь него */ busy: (d: number, e: number) => unknown, put: (q: typeof quad) => void) {
  const r = SIDE / 2; quad.mat = mat;
  for (let d = 0; d < 6; d++) { if (!(open >> d & 1)) continue;
    const h = h32(x * 7 + d, y, z), b = (i: number) => (h >>> i * 4 & 15) / 15, k = d >> 1, s = d & 1 ? -1 : 1, i = (k + 1) % 3, j = (k + 2) % 3;
    // e — вдоль плоскости, f — поперёк: повёрнуты вокруг грани и наклонены, один край уходит в блок, другой торчит наружу
    const w = b(0) * Math.PI * 2, tu = (b(1) - .5) * .9, tv = (b(2) - .5) * .9, e = [0, 0, 0], f = [0, 0, 0], c = Math.cos(w), n = Math.sin(w), at = (.54 + .16 * b(3)) * s;
    e[i] = c * Math.cos(tu); e[j] = n * Math.cos(tu); e[k] = Math.sin(tu); f[i] = -n * Math.cos(tv); f[j] = c * Math.cos(tv); f[k] = Math.sin(tv); if (s > 0) for (let a = 0; a < 3; a++) f[a] = -f[a]; // лицом — наружу: изнанку видеокарта не рисует (lush.ts)
    const mv = [0, 0, 0]; for (const a of [i, j]) mv[a] = (busy(d, a * 2 + 1) ? .5 : 0) - (busy(d, a * 2) ? .5 : 0);
    for (let v = 0; v < 4; v++) { const p = v < 2 ? -r : r, q = v === 0 || v === 3 ? r : -r; for (let a = 0; a < 3; a++) quad.p[v * 3 + a] = e[a] * p + f[a] * q + (a === k ? at : mv[a]); }
    quad.d = d; quad.n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; /* нормаль — самой плоскости: по ней видно, что она ребром; свет берём по грани d (texarr.ts) */ // светлота — как у самой грани блока: иначе вблизи крона светлее, чем вдали (заметил пользователь 2026-12-26)
    put(quad);
  }
}
