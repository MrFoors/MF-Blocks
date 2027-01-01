// Сборка кусков в потоке, что создаёт землю (client/landWorker.ts): своего потока не заводим — на телефоне быстрых ядер два. Страница (meshJobs.ts) шлёт таблицы палитры
// (модели — числами, материалы — номерами) и снимок куска с краем соседей, обратно — готовые вершины: всё одного материала подряд, страница их не копирует
import { blendColor, setColors, type Colors, type Tint } from '../core/world/biomes.ts';
import { softly } from '../core/world/soft.ts';
import { CH, SLAB, type Area } from '../core/world/world.ts';
import { mesher, seeOf, type Env, type G, type Info, type Slab, type Tables } from './mesh.ts';

/** слой снимка: 64×64 своих блоков и край соседей — z −1 и z 64 (x −1…64), x −1 и x 64 (z 0…63) */
export const RIM = 260, LAYER = CH * CH + RIM;
/** прибавка к таблицам (from — с какого номера; 0 — всё заново) */
export type More = { from: number, tabs: Record<Exclude<keyof Tables, 'T' | 'Lk'> | 'fall', Uint8Array>, T: any[], stamps: any[], Lk: Int32Array, infos: [number, Info][], colors?: Colors, leaves: string, /** сглаживание биомов */ blend: number, water: any };
export type Job = { id: number, x: number, z: number, y0: number, min: number, cutY: number, /** y0…: есть ли слой */ has: Uint8Array, buf: Uint16Array, cells: number[], /** из этих клеток нужно только, сквозь что видно */ deep?: number[], areas: (Area | undefined)[], bare: [number, number, number, number][] };
/** часть — один материал одного вида (0 — земля, 1…4 — веточки по четвертям, 5 — растения): клетки и сколько в каждой вершин; d — грани по сторонам, подряд */
export type Part = { kind: number, mat: number, two: boolean, cells: number[], v: number[], d: number };
export type Done = { id: number, buf: Uint16Array, /** сколько собирал поток */ ms?: number, /** есть то, что умеет только страница */ odd?: boolean, cells?: [cell: number, see: number, inst: Map<number, number[]>, deep?: boolean][], parts?: Part[], p?: Uint16Array, u?: Uint16Array, c?: Uint8Array, n?: Int8Array, d?: Uint32Array };

/** собранные клетки — в общие массивы: по виду, материалу (в порядке появления, как в chunks.ts) и клетке */
export function pack(list: [number, Slab][]) {
  const parts: (Part & { g: G[] })[] = []; let v = 0, nd = 0;
  for (let kind = 0; kind < 6; kind++) { const by = new Map<any, Part & { g: G[] }>(); for (const [cell, s] of list) for (const [mat, g] of kind === 5 ? s.deco : kind ? s.twigs[kind - 1] : s.groups) { if (!g.v) continue; let a = by.get(mat); if (!a) by.set(mat, a = { kind, mat, two: g.two, cells: [], v: [], d: g.d!.length, g: [] }); a.cells.push(cell); a.v.push(g.v); a.g.push(g); v += g.v; nd += g.d!.length; } parts.push(...by.values()); }
  const p = new Uint16Array(v * 4), u = new Uint16Array(v * 2), c = new Uint8Array(v * 4), n = new Int8Array(v * 4), d = new Uint32Array(nd); let o = 0, q = 0;
  for (const a of parts) for (const g of a.g) { p.set(g.p, o * 4); u.set(g.u, o * 2); c.set(g.c, o * 4); n.set(g.n, o * 4); d.set(g.d!, q); o += g.v; q += g.d!.length; }
  return { parts: parts.map(({ g, ...a }) => a), p, u, c, n, d };
}
/** обратно в клетки: куски общих массивов, без копий */
export function unpack(m: Done): Map<number, Slab> {
  const out = new Map<number, Slab>(m.cells!.map(([q, see, inst, deep]) => [q, { groups: new Map(), twigs: [0, 1, 2, 3].map(() => new Map()), deco: new Map(), inst, see, ...deep && { deep } }])); let o = 0, q = 0;
  for (const a of m.parts!) a.cells.forEach((cell, i) => { const v = a.v[i], s = out.get(cell)!; (a.kind === 5 ? s.deco : a.kind ? s.twigs[a.kind - 1] : s.groups).set(a.mat, { p: m.p!.subarray(o * 4, (o + v) * 4), u: m.u!.subarray(o * 2, (o + v) * 2), c: m.c!.subarray(o * 4, (o + v) * 4), n: m.n!.subarray(o * 4, (o + v) * 4), v, two: a.two, d: m.d!.subarray(q, q + a.d) }); o += v; q += a.d; });
  return out;
}
const KIND: Record<Tint, number> = { grass: 0, foliage: 1, dry: 2, water: 3 };
/** сторона потока: таблицы и просьбы → ответ и что передать без копии */
export function meshServer() {
  const tab = { T: [] as any[], O: new Uint8Array(0), Hd: new Uint8Array(0), C: new Uint8Array(0), Lv: new Uint8Array(0), Oc: new Uint8Array(0), By: new Uint8Array(0), Ft: new Uint8Array(0), Fa: new Uint8Array(0), Lq: new Uint8Array(0), Sd: new Uint8Array(0), Ov: new Uint8Array(0), Bk: new Uint8Array(0), fall: new Uint8Array(0), Lk: new Int32Array(0) } as Tables & { fall: Uint8Array, Lk: Int32Array };
  let stamps: any[] = [], infos: Info[] = [], leaves = 'off', blend = 2, water: any = null;
  const learn = (m: More) => { const n = m.from + m.T.length; if (!m.from) { tab.T = []; stamps = []; infos = []; }
    for (const k of Object.keys(m.tabs) as (keyof More['tabs'])[]) { const a = new Uint8Array(n); a.set(tab[k].subarray(0, m.from)); a.set(m.tabs[k], m.from); tab[k] = a; } { const a = new Int32Array(n); a.set(tab.Lk.subarray(0, m.from)); a.set(m.Lk, m.from); tab.Lk = a; }
    tab.T.length = stamps.length = m.from; tab.T.push(...m.T); stamps.push(...m.stamps); for (const [i, f] of m.infos) infos[i] = f; if (m.colors) setColors(m.colors); leaves = m.leaves; blend = m.blend; water = m.water; };
  const build = (m: Job): Done => {
    const { buf, y0, areas } = m, H = m.has.length, X = m.x * CH, Z = m.z * CH, layers = new Map<number, Uint16Array>(); m.has.forEach((h, i) => { if (h) layers.set(y0 + i, buf.subarray(i * LAYER, i * LAYER + CH * CH)); });
    const idAt = (x: number, y: number, z: number) => { x -= X; z -= Z; y -= y0; if (y < 0 || y >= H) return 0; const o = y * LAYER; if (z < 0) return buf[o + 4096 + x + 1]; if (z > 63) return buf[o + 4162 + x + 1]; return x < 0 ? buf[o + 4228 + z] : x > 63 ? buf[o + 4292 + z] : buf[o + z * 64 + x]; };
    const soft = softly((x, z) => areas[x - m.x + 1 + (z - m.z + 1) * 3], () => m.min), in1 = (v: number, a: number) => v < a ? a : v > a + 63 ? a + 63 : v, biomeAt = (x: number, y: number, z: number) => soft.at(x, y, z) ?? soft.at(in1(x, X), y, in1(z, Z)) ?? 'plains'; // соседа ещё нет — цвет у края как у своего ближнего блока
    const rgb = new Map<number, number[] | null>(), odd = new Map(m.bare.map(([x, y, z, id]) => [x + ',' + y + ',' + z, id]));
    const make = mesher({ ...tab, idAt, min: m.min, cutY: m.cutY, leaves, water, info: (mat, leaf) => leaf && infos[mat * 2 + 1] || infos[mat * 2] /* у воды вокруг листвы своей «лиственной» картинки нет */, stamp: id => stamps[id], lushOf: t => t.lush, fall: id => !!tab.fall[id], moving: () => odd.size > 0, bare: (x, y, z) => odd.size && odd.get(x + ',' + y + ',' + z) || 0,
      rgb: (kind, x, y, z) => { let k = ((y - m.min >> 2) * 4 + KIND[kind]) * 4096 + (z - Z) * 64 + x - X, c = rgb.get(k); if (c === null || c === undefined && soft.near(x, y, z, blend)) { rgb.set(k, null); k = -1 - (((y - m.min) * 4 + KIND[kind]) * 4096 + (z - Z) * 64 + x - X); c = rgb.get(k); } /* у границы биомов цвет свой на каждой высоте, а не один на четыре слоя */ if (!c) { const v = blendColor(kind, biomeAt, x, y, z, soft.mixed, blend); rgb.set(k, c = [0, 0, 0, v >> 16, v >> 8 & 255, v & 255]); } return c; } });
    const list: [number, Slab][] = []; for (const q of m.cells) { const s = make({ x: m.x, z: m.z, layers }, q); if (!s) return { id: m.id, buf, odd: true }; list.push([q, s]); }
    return { id: m.id, buf, cells: [...list.map(([q, s]): NonNullable<Done['cells']>[0] => [q, s.see, s.inst]), ...(m.deep ?? []).map((q): NonNullable<Done['cells']>[0] => [q, seeOf(layers, q, leaves.endsWith('*') ? tab.O : tab.Hd), new Map(), true])], ...pack(list) };
  };
  return (m: { more?: More, job?: Job }): [Done, ArrayBuffer[]] | null => { if (m.more) learn(m.more); if (!m.job) return null; const r = build(m.job); return [r, [r.buf, r.p, r.u, r.c, r.n, r.d].flatMap(a => a ? [a.buffer as ArrayBuffer] : [])]; };
}
/** слушать порт страницы */
export function serveMesh(port: MessagePort) { const work = meshServer(); port.onmessage = ({ data }) => { try { const t = performance.now(), r = work(data); if (r) { r[0].ms = performance.now() - t; port.postMessage(r[0], r[1]); } } catch (e) { port.postMessage({ id: data.job?.id, error: String((e as Error)?.stack ?? e) }); } }; }
