// Сборка куска в потоке (render/meshPort.ts) даёт те же вершины, что на странице: снимок с краем соседей, числа вместо материалов, склейка и обратно в клетки
import test from 'node:test';
import assert from 'node:assert/strict';
import { mesher, seeOf, U0, U1, type Env, type Info } from '../src/render/mesh.ts';
import { onDone, openLines, send, closeLines, cancel } from '../src/render/meshJobs.ts';
import { serveMesh } from '../src/render/meshPort.ts';
import { World, ck } from '../src/core/world/world.ts';
import { blendColor, setBiomeData } from '../src/core/world/biomes.ts';

const bytes = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], D = ['east', 'west', 'up', 'down', 'south', 'north'];
const cube = (mat: any) => ({ opaque: !mat.water, cube: true, boxes: [[-.5, -.5, -.5, .5, .5, .5]], quads: N.map((n, di) => { const k = n.findIndex(c => c), a = (k + 1) % 3, b = (k + 2) % 3, p: number[] = []; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = [0, 0, 0]; v[k] = n[k] / 2; v[a] = i / 2; v[b] = j / 2; p.push(...v); } return { p, n, di, d: D[di], u: [0, 0, 1, 0, 1, 1, 0, 1], gx: null, gz: null, mat }; }) });

test('поток собирает то же, что страница', async t => {
  t.after(() => { closeLines(); port?.close(); }); let port: MessagePort | undefined, stale: number[] = [];
  setBiomeData({ plains: { temperature: .8, downfall: .4, effects: { water_color: '#3f76e4', grass_color: '#91bd59' } }, swamp: { temperature: .8, downfall: .9, effects: { water_color: '#617b64', grass_color: '#6a7039' } } });
  const w = new World(); w.min = -64; w.max = 319; const stone = w.id('stone'), grass = w.id('grass'), water = w.id('water'), weed = w.id('weed'), slab = w.id('slab'), r = (x: number, y: number, z: number) => (Math.imul(x * 73 + y * 179 + z * 283, 1103515245) >>> 16) % 100;
  for (let x = -66; x < 130; x++) for (let z = -66; z < 130; z++) for (let y = -9; y < 9; y++) { const q = r(x, y, z), h = y < 0 ? q < 90 ? stone : 0 : q < 20 ? grass : q < 30 ? water : q < 35 ? weed : q < 38 ? slab : 0; if (h) w.setId(x, y, z, h); }
  for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) w.areas.set(ck(x, z), { names: ['plains', 'swamp'], ids: Uint8Array.from({ length: 96 * 256 }, (_, i) => (i ^ i >> 3 ^ x) & 1) });
  const M = [{ n: 'камень' }, { n: 'трава', kind: 'grass' }, { n: 'вода', kind: 'water', water: 1 }, { n: 'цветок', kind: 'grass' }], T = [null, cube(M[0]), cube(M[1]), cube(M[2]), { quads: [], boxes: [] }, { quads: [], boxes: [[-.5, -.5, -.5, .5, 0, .5]] }] as any[];
  const info = (m: any): Info => ({ mat: m, layer: M.indexOf(m), r: 9, g: 8, b: 7, kind: m.kind ?? null, two: !!m.water }), b = (...l: number[]) => Uint8Array.from(l), stamp = () => ({ weed: true, mats: [{ ...info(M[3]), p: Uint16Array.from({ length: 16 }, (_, i) => i & 3 ? U0 * U1 + i * 60 : U0 * U1), u: new Uint16Array(8).fill(5), n: new Int8Array(16).fill(3) }] });
  const tabs = { T, O: b(0, 1, 1, 0, 0, 0), Hd: b(0, 1, 1, 0, 0, 0), C: b(0, 1, 1, 1, 0, 0), Lv: b(0, 0, 0, 0, 0, 1), Oc: b(0, 1, 1, 0, 0, 0), Ft: b(0, 0, 0, 1, 0, 1) /* 5 — ещё и листва в воде */, Fa: b(0, 0, 0, 8, 0, 8), Lq: b(0, 0, 0, 1, 0, 0), Sd: b(0, 1, 1, 0, 0, 1), Ov: b(0, 0, 0, 0, 0, 0), By: b(0, 1, 1, 0, 1, 1), Lk: [0, 1, 2, 3, 4, 5], Bk: b(0, 0, 0, 0, 0, 0) };
  const env: Env = { ...tabs, idAt: (x, y, z) => w.idAt(x, y, z), min: w.min, cutY: 999, leaves: 'off', rgb: (k, x, y, z) => { const v = blendColor(k, (a, c, d) => w.biomeAt(a, c, d), x, y, z); return [0, 0, 0, v >> 16, v >> 8 & 255, v & 255]; }, info, stamp, lushOf: () => null, water: T[3], fall: () => false, bare: (x, y, z) => x === 5 && y === 0 && z === 5 ? 1e6 : 0 };
  port = openLines(1)[0]; serveMesh(port); const cells: number[] = []; for (let c = -2; c < 2; c++) for (let q = 0; q < 16; q++) cells.push(c * 16 + q);
  const ask = (deep: Set<number> | null = null) => { const p = new Promise<Map<number, any> | null>(ok => onDone((_, c, _left, s) => { stale = s; ok(c); })); assert.ok(send(w, ck(0, 0), cells, { ...tabs, fall: b(0, 0, 0, 0, 0, 0), water: 3, leaves: 'off', info, stamp, lush: m => m }, 999, [[5, 0, 5, 1e6]], stone, deep)); return p; };
  const make = mesher(env), same = (got: Map<number, any>) => { let v = 0; for (const q of got.keys()) { const a = make({ ...w.chunks.get(ck(0, 0))!, x: 0, z: 0 }, q)!, s = got.get(q); assert.equal(s.see, a.see); assert.deepEqual([...s.inst], [...a.inst]);
    for (const [x, y] of [[a.groups, s.groups], [a.deco, s.deco]]) { assert.equal(x.size, y.size); for (const [m, g] of x) { v += g.v; for (const f of ['p', 'u', 'c', 'n', 'd']) assert.ok(Buffer.compare(bytes(y.get(m)[f]), bytes((g as any)[f])) === 0, `${q} ${m.n} ${f}`); } } } return v; };
  const first = (await ask())!; assert.equal(first.size, cells.length); assert.ok(same(first) > 10000);
  // глубокие клетки: граней нет, а сквозь что видно — то же, что у собранной
  const deep = new Set(cells.filter(q => q < 0)), part = (await ask(deep))!; assert.equal(part.size, cells.length); for (const [q, s] of part) { assert.equal(!!s.deep, deep.has(q)); assert.equal(s.see, first.get(q).see, 'клетка ' + q); assert.equal(s.see, seeOf(w.chunks.get(ck(0, 0))!.layers, q, tabs.Hd)); if (s.deep) assert.equal(s.groups.size + s.deco.size + s.inst.size, 0); }
  // клетку изменили, пока поток считал, — её ответ не берём; второй снимок лежит в вернувшейся памяти
  w.setId(3, 3, 3, w.idAt(3, 3, 3) ? 0 : 1); const wait = ask(); cancel(ck(0, 0), false, [0]); const next = (await wait)!; assert.deepEqual(stale, [0]); next.delete(0); assert.equal(next.size, cells.length - 1); same(next);
  // восточного соседа и угла ещё нет: край считается закрытым (стен до дна нет), цвет у края — как у своего ближнего блока
  for (const k of [ck(1, 0), ck(-1, 1)]) { w.chunks.delete(k); w.areas.delete(k); } const gone = (x: number, z: number) => !w.chunks.has(ck(x >> 6, z >> 6)), in1 = (v: number) => Math.max(0, Math.min(63, v));
  const edge = mesher({ ...env, idAt: (x, y, z) => gone(x, z) ? stone : w.idAt(x, y, z), rgb: (k, x, y, z) => { const v = blendColor(k, (a, c, d) => gone(a, d) ? w.biomeAt(in1(a), c, in1(d)) : w.biomeAt(a, c, d), x, y, z); return [0, 0, 0, v >> 16, v >> 8 & 255, v & 255]; } });
  const cut = (await ask())!; for (const q of cut.keys()) { const a = edge({ ...w.chunks.get(ck(0, 0))!, x: 0, z: 0 }, q)!; for (const [m, g] of a.groups) for (const f of ['p', 'c']) assert.ok(Buffer.compare(bytes(cut.get(q)!.groups.get(m)[f]), bytes((g as any)[f])) === 0, `край ${q} ${m.n} ${f}`); }
});

test('между клетками тропинки и грядки боков нет', () => {
  // модель ниже блока на 1/16, стороны — у самой границы. Ошибка возвращалась дважды: 26.12 и 29.12 (общая сетка для мелких моделей пошла в обход проверки соседа)
  const mat = { n: 'тропинка' }, t = cube(mat) as any; t.opaque = t.cube = false; t.boxes = [[-.5, -.5, -.5, .5, .4375, .5]]; t.quads = t.quads.map((q: any) => ({ ...q, p: q.p.map((v: number, i: number) => i % 3 === 1 && v > 0 ? .4375 : v) }));
  const w = new World(); w.min = -64; w.max = 319; const path = w.id('dirt_path'), soil = w.id('farmland'); for (let x = 2; x < 6; x++) for (let z = 2; z < 5; z++) w.setId(x, 0, z, x < 4 ? path : soil);
  const b = (...l: number[]) => Uint8Array.from(l), z3 = b(0, 0, 0), info = (m: any): Info => ({ mat: m, layer: 0, r: 9, g: 8, b: 7, kind: null, two: false });
  const env = { T: [null, t, t], O: z3, Hd: z3, C: b(0, 2, 2), Lv: z3, Oc: z3, Ft: z3, Fa: z3, Lq: z3, Sd: b(0, 1, 1), Ov: z3, By: z3, Lk: [0, 1, 2], Bk: b(0, 1, 1), idAt: (x: number, y: number, z: number) => w.idAt(x, y, z), min: w.min, cutY: 999, leaves: 'off', rgb: () => [0, 0, 0, 9, 9, 9], info, stamp: () => null, lushOf: () => null, water: null, fall: () => false, bare: () => 0 } as unknown as Env;
  const s = mesher(env)({ ...w.chunks.get(ck(0, 0))!, x: 0, z: 0 }, 0)!; let sides = 0; for (const g of s.groups.values()) for (let i = 0; i < g.v; i += 4) if (g.n[i * 4]) { const x = g.p[i * 4] / U1 - U0; sides++; assert.ok(Math.abs(x - 1.5) < .01 || Math.abs(x - 5.5) < .01, `бок внутри, x = ${x}`); }
  assert.ok(sides >= 2);
});
