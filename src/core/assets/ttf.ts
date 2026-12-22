// Шрифт игры → настоящий шрифт браузера. Буквы Minecraft — картинки (font/include/default.json: таблица знаков и её картинка); каждый пиксель буквы
// становится квадратиком, и из них собирается TrueType прямо в браузере — чужого шрифта в репозитории нет, ресурспаки подхватываются. Без браузера.
// Мерки как в игре: строка 9 пикселей, буквы стоят на 7-м; ширина буквы — до последнего непустого столбца + 1 (BitmapProvider.getActualGlyphWidth)
import type { Img } from './png.ts';

export type Glyph = { ch: number, adv: number, /** x, y (вверх от строки), ширина, высота — в пикселях */ rects: number[][] };
export type Sheet = { chars: string[], height?: number, ascent: number };
/** буквы из картинки: клетка — ширина картинки / знаков в ряду */
export function sheetGlyphs(im: Img, p: Sheet, have: Map<number, Glyph>) {
  const rows = p.chars.map(r => [...r]), cw = Math.floor(im.w / rows[0].length), chh = Math.floor(im.h / rows.length), k = (p.height ?? 8) / chh;
  rows.forEach((row, ry) => row.forEach((c, rx) => {
    const ch = c.codePointAt(0)!; if (!ch || ch > 0xffff || have.has(ch)) return; const on = (x: number, y: number) => im.data[((ry * chh + y) * im.w + rx * cw + x) * 4 + 3] > 0;
    let w = 0; const open = new Map<string, number[]>(), rects: number[][] = [];
    for (let y = 0; y < chh; y++) { const seen = new Set<string>();
      for (let x = 0; x < cw; x++) { if (!on(x, y)) continue; const x0 = x; while (x < cw && on(x, y)) x++; w = Math.max(w, x); const key = x0 + ':' + x; seen.add(key);
        const r = open.get(key); if (r) r[3]++; else { const n = [x0, y, x - x0, 1]; open.set(key, n); rects.push(n); } }
      for (const q of [...open.keys()]) if (!seen.has(q)) open.delete(q); } // одинаковые отрезки друг под другом — один прямоугольник
    have.set(ch, { ch, adv: Math.floor(.5 + w * k) + 1, rects: rects.map(([x, y, a, b]) => [x * k, p.ascent - (y + b) * k, a * k, b * k]) });
  }));
}
const U = 128, EM = 8 * U; // пиксель — 128 единиц, размер шрифта 8px — ровно пиксель в пиксель
class Out { b: number[] = []; u8(...v: number[]) { for (const x of v) this.b.push(x & 255); return this; } u16(...v: number[]) { for (const x of v) this.b.push(x >> 8 & 255, x & 255); return this; } u32(...v: number[]) { for (const x of v) this.b.push(x >>> 24, x >>> 16 & 255, x >>> 8 & 255, x & 255); return this; } }
/** собрать TrueType из букв; name — имя шрифта */
export function buildTtf(list: Glyph[], name: string): ArrayBuffer {
  const gs = [...list].sort((a, b) => a.ch - b.ch), all: Glyph[] = [{ ch: -1, adv: 6, rects: [[0, 0, 5, 1], [0, 6, 5, 1], [0, 1, 1, 5], [4, 1, 1, 5]] }, ...gs]; // 0 — «нет буквы»
  const glyf = new Out(), loca = new Out(), hmtx = new Out(); let maxC = 0, box = [0, 0, 0, 0], advMax = 0;
  for (const g of all) {
    loca.u32(glyf.b.length); const r = g.rects.map(q => q.map(v => Math.round(v * U))), adv = Math.round(g.adv * U); advMax = Math.max(advMax, adv);
    const x0 = r.length ? Math.min(...r.map(q => q[0])) : 0, y0 = r.length ? Math.min(...r.map(q => q[1])) : 0, x1 = r.length ? Math.max(...r.map(q => q[0] + q[2])) : 0, y1 = r.length ? Math.max(...r.map(q => q[1] + q[3])) : 0; hmtx.u16(adv, x0);
    if (!r.length) continue; maxC = Math.max(maxC, r.length); box = [Math.min(box[0], x0), Math.min(box[1], y0), Math.max(box[2], x1), Math.max(box[3], y1)];
    glyf.u16(r.length, x0, y0, x1, y1); r.forEach((_, i) => glyf.u16(i * 4 + 3)); glyf.u16(0); for (let i = 0; i < r.length * 4; i++) glyf.u8(1);
    const pts = r.flatMap(([x, y, w, h]) => [[x, y], [x, y + h], [x + w, y + h], [x + w, y]]); // по часовой стрелке — закрашено
    for (const a of [0, 1]) { let p = 0; for (const q of pts) { glyf.u16(q[a] - p); p = q[a]; } } while (glyf.b.length % 4) glyf.u8(0);
  }
  loca.u32(glyf.b.length);
  const seg: [number, number, number][] = []; gs.forEach((g, i) => { const l = seg.at(-1); if (l && l[1] === g.ch - 1) l[1]++; else seg.push([g.ch, g.ch, i + 1]); }); seg.push([0xffff, 0xffff, 0]); // cmap 4: отрезки подряд идущих знаков
  const n = seg.length, e = Math.floor(Math.log2(n)), sub = new Out().u16(4, 16 + n * 8, 0, n * 2, 2 ** (e + 1), e, n * 2 - 2 ** (e + 1), ...seg.map(s => s[1]), 0, ...seg.map(s => s[0]), ...seg.map(s => s[2] ? s[2] - s[0] : 1), ...seg.map(() => 0));
  const names = [[1, name], [2, 'Regular'], [3, name], [4, name], [6, name.replace(/ /g, '')]] as [number, string][], nt = new Out().u16(0, names.length, 6 + names.length * 12), ns = new Out();
  for (const [id, s] of names) { nt.u16(3, 1, 0x409, id, s.length * 2, ns.b.length); for (const c of s) ns.u16(c.charCodeAt(0)); }
  const asc = 7 * U, desc = 2 * U, T: Record<string, number[]> = {
    'OS/2': new Out().u16(4, 5 * U, 400, 5, 0, 5 * U, 5 * U, 0, U, 5 * U, 5 * U, 0, 4 * U, U, 3 * U, 0).u8(...Array(10).fill(0)).u32(1 | 1 << 9, 0, 0, 0).u8(77, 70, 32, 32).u16(64, gs[0].ch, gs.at(-1)!.ch, asc, -desc, 0, Math.max(asc, box[3]), Math.max(desc, -box[1])).u32(1 | 4, 0).u16(5 * U, 7 * U, 0, 32, 1).b,
    cmap: [...new Out().u16(0, 1, 3, 1).u32(12).b, ...sub.b], glyf: glyf.b,
    head: new Out().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(3, EM).u32(0, 0, 0, 0).u16(...box, 0, 8, 2, 1, 0).b,
    hhea: new Out().u32(0x10000).u16(asc, -desc, 0, advMax, 0, 0, box[2], 1, 0, 0, 0, 0, 0, 0, 0, all.length).b, hmtx: hmtx.b, loca: loca.b,
    maxp: new Out().u32(0x10000).u16(all.length, maxC * 4, maxC, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0).b, name: [...nt.b, ...ns.b], post: new Out().u32(0x30000, 0).u16(-U, U).u32(0, 0, 0, 0, 0).b };
  const tags = Object.keys(T).sort(), k = Math.floor(Math.log2(tags.length)), dir = new Out().u32(0x10000).u16(tags.length, 2 ** k * 16, k, tags.length * 16 - 2 ** k * 16), body: number[] = []; const base = 12 + tags.length * 16;
  const sum = (b: number[]) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = s + ((b[i] << 24 | (b[i + 1] ?? 0) << 16 | (b[i + 2] ?? 0) << 8 | (b[i + 3] ?? 0)) >>> 0) >>> 0; return s; }; let headAt = 0;
  for (const t of tags) { if (t === 'head') headAt = base + body.length; dir.u8(...[...t].map(c => c.charCodeAt(0))).u32(sum(T[t]), base + body.length, T[t].length); for (const v of T[t]) body.push(v); while (body.length % 4) body.push(0); }
  const file = [...dir.b]; for (const v of body) file.push(v); const adj = 0xb1b0afba - sum(file) >>> 0; new Out().u32(adj).b.forEach((v, i) => file[headAt + 8 + i] = v);
  return new Uint8Array(file).buffer;
}
