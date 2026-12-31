// Своя пышная листва: где стоят плоскости (картинка и материал — lush.ts). Без three.js — нужно и потоку сборки (mesh.ts)
export const SIDE = 2; // плоскость в блоках: точки картинки — того же размера, что у самой листвы
export const h32 = (x: number, y: number, z: number) => { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = Math.imul(h ^ h >>> 13, 1274126177); return (h ^ h >>> 16) >>> 0; };

const quad = { mat: null as any, p: new Array<number>(12), u: new Array<number>(8), n: [0, 0, 0], d: 0, /** вторая плоскость блока: видна только вблизи (thin.ts, LUSH_BOTH) */ spare: false };
/** Две стоячие плоскости крест-накрест сквозь блок x, y, z, на полблока шире него во все стороны: листья стоят ровно, край кроны круглый.
 *  open — какие грани блока наружу (1 << 0…5: +x −x +y −y +z −z). put получает каждую (одна и та же запись — сразу разложить) */
export function lush(mat: any, x: number, y: number, z: number, open: number, /** у стороны d (и наискосок от неё, со стороны e) что-то стоит: снег, люк, плита. Туда листья не растут — плоскость обрезана по краю блока */ busy: (d: number, e: number) => unknown, put: (q: typeof quad) => void) {
  const h = h32(x, y, z), b = (i: number) => (h >>> i * 4 & 15) / 15, turn = (.26 + .3 * b(0)) * (h & 0x40000000 ? 1 : -1), mx = (b(1) - .5) * .14, my = (b(2) - .5) * .14, mz = (b(3) - .5) * .14; quad.mat = mat;
  const shut = (d: number) => !(open >> d & 1) || busy(d, d), top = shut(2) ? .5 : 1 + my, low = shut(3) ? .5 : 1 - my; // от середины блока вверх и вниз; за закрытой гранью — соседняя листва, там плоскости не видно
  const lone = (open & open - 1) === 0; // наружу одна грань (стена, крыша кроны) — хватит одной плоскости, вторую не разглядеть, а кадр в лесу с ней дороже
  for (let k = 0; k < 2; k++) {
    if (lone && k !== (open & 3 ? 1 : open & 48 ? 0 : h >>> 28 & 1)) continue;
    const a = turn + (k ? Math.PI / 2 + (b(4) - .5) * .3 : 0), c = Math.cos(a), s = Math.sin(a), px = k ? 2 : 0, long = Math.max(Math.abs(c), Math.abs(s)); // вдоль x (k = 0) или z: концы плоскости — у этих двух соседей
    // концы: за закрытую или занятую сторону — не дальше её края; и вбок, куда плоскость наклонена, — если там занято
    const end = (m: number) => { const X = c * m > 0 ? 0 : 1, Z = s * m > 0 ? 4 : 5, d = k ? Z : X, e = k ? X : Z, side = Math.min(Math.abs(c), Math.abs(s)); return Math.min(shut(d) || busy(d, 2) || busy(d, 3) ? .5 / long - .08 : 1, busy(e, e) ? .44 / side : 1); }, r = end(1), l = end(-1);
    for (let v = 0; v < 4; v++) { const e = v < 2 ? -l : r, f = v === 0 || v === 3 ? top : -low; quad.p[v * 3] = c * e + mx; quad.p[v * 3 + 1] = f; quad.p[v * 3 + 2] = s * e + mz; quad.u[v * 2] = (e + 1) / 2; quad.u[v * 2 + 1] = (f - my + 1) / 2; }
    // свет — той наружной грани блока, куда плоскость смотрит; нет — той, где плоскость торчит из бока; с боков крона — сверху, потом снизу (верх светлее боков: иначе у края кроны светлые пятна)
    const w = k ? 0 : 4; quad.d = open >> w & 3 ? w + (open >> w & 1 && !(open >> w & 2 && h & 0x20000000) ? 0 : 1) : open >> px * 2 & 3 ? px * 2 + (open >> px * 2 & 1 ? 0 : 1) : open & 4 ? 2 : 3;
    quad.spare = !lone && k === (h >>> 28 & 1); quad.n[0] = -s; quad.n[2] = c; put(quad);
  }
}
