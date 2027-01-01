// Сборка кусков бесконечного мира в потоках земли — сторона страницы (сторона потока — meshPort.ts). Устройство — как у Sodium: вершины считают фоновые потоки по снимку куска с краем соседей,
// страница принимает готовое. Правка рукой собирается на странице — видна в том же кадре (chunks.ts, rebuild).
// ponytail: ресурспак с соединёнными текстурами (CTM) — по-прежнему на странице: его правила — функции
import { colors } from '../core/world/biomes.ts';
import { CH, SLAB, ck, ckXZ, type World } from '../core/world/world.ts';
import type { Info, Slab, Stamp, Tables } from './mesh.ts';
import { LAYER, unpack, type Done, type Job, type More } from './meshPort.ts';

type Src = Tables & { fall: Uint8Array, water: number, leaves: string, blend?: number, info(m: any, leaf: boolean): Info, stamp(id: number): Stamp, lush(m: any): any };
type Line = { port: MessagePort, ver: number, sent: number, infos: number, jobs: Map<number, number>, dead?: boolean };
let lines: Line[] = [], ver = 1, n = 0, wait: ReturnType<typeof setInterval> | undefined;
/** в работе: кусок → номер просьбы и клетки, что ещё годятся (правка клетку вычёркивает) */ const flying = new Map<number, { id: number, left: Set<number>, line: Line, t: number }>();
/** куски, что умеет собрать только страница */ const own = new Set<number>();
/** замер: снимок и приём на странице, мс; сколько собрали потоки */ export const jobStats = { ms: 0, n: 0, lost: 0, /** работа потоков, мс */ away: 0 };
let done: (k: number, cells: Map<number, Slab> | null, left: Set<number>, /** изменились, пока поток считал */ stale: number[]) => void = () => { }; export const onDone = (f: typeof done) => { done = f; };

// ─── ТАБЛИЦЫ: модели — числами, материалы — номерами (с 1), один раз на все потоки ───
let T: any[] = [], stamps: any[] = [], infos: [number, Info][] = [], num = new Map<any, number>(), leafed = new Set<number>(), mats: any[] = [], arr = new Map<any, number>(), leavesNow = '';
/** модели сменились — потокам всё заново; что в работе — уже не годится */
export function forget() { ver++; T = []; stamps = []; infos = []; num = new Map(); leafed = new Set(); mats = []; arr = new Map(); own.clear(); for (const k of [...flying.keys()]) cancel(k, true); }
const flat = (f: Info): any => { let i = arr.get(f.mat); if (i === undefined) arr.set(f.mat, i = mats.push(f.mat) - 1); return { ...f, mat: i }; };
function matNo(m: any, s: Src, leaf = false) {
  let i = num.get(m); if (!i) { num.set(m, i = num.size + 1); infos.push([i * 2, flat(s.info(m, false))]); } if (leaf && !leafed.has(i)) { leafed.add(i); infos.push([i * 2 + 1, flat(s.info(m, true))]); } return i;
}
function learn(s: Src) {
  if (s.leaves + (s.blend ?? 2) !== leavesNow) { if (T.length) forget(); leavesNow = s.leaves + (s.blend ?? 2); }
  for (let i = T.length; i < s.T.length; i++) { const t = s.T[i], q = (a: any) => ({ p: a.p, n: a.n, u: a.u, gx: a.gx, gy: a.gy, gz: a.gz, di: a.di, d: a.d, mat: a.mat && matNo(a.mat, s, !!s.Lv[i] && a.di >= 0), ...(a.ctm || a.ov) && { ctm: true } }); if (!t) { T.push(null); stamps.push(null); continue; }
    const face = s.C[i] || s.Lq[i], plant = !face && !t.boxes?.length, crown = s.Lv[i] && s.leaves.startsWith('own') && t.quads.find((a: any) => a.di >= 0 && a.mat?.map)?.mat;
    T.push({ quads: face || s.Bk[i] ? t.quads.map(q) : [], boxes: t.boxes, overlay: t.overlay && matNo(t.overlay, s), lush: crown ? matNo(s.lush(crown), s) : 0 }); const st = plant && s.stamp(i); stamps.push(st ? { weed: st.weed, mats: st.mats.map(flat) } : null); }
}
const TABS = ['O', 'Hd', 'C', 'Lv', 'Oc', 'Ft', 'Fa', 'Lq', 'Sd', 'Ov', 'By', 'Bk', 'fall'] as const;
function more(l: Line, s: Src): More | undefined {
  const from = l.ver === ver ? l.sent : 0; if (l.ver === ver && from === T.length) return; if (!from) l.infos = 0;
  const m: More = { from, tabs: Object.fromEntries(TABS.map(k => [k, s[k].slice(from, T.length)])) as More['tabs'], T: T.slice(from), stamps: stamps.slice(from), Lk: Int32Array.from({ length: T.length - from }, (_, i) => s.Lk[from + i]), infos: infos.slice(l.infos), leaves: s.leaves, blend: s.blend ?? 2, water: T[s.water], ...!from && { colors: colors() } };
  l.ver = ver; l.sent = T.length; l.infos = infos.length; return m;
}
// ─── СНИМОК КУСКА ───
const spare: Uint16Array[] = [];
let wall = new Uint16Array(0);
/** solid — номер сплошного блока: им считается край куска, которого ещё нет. Поэтому стен до дна не будет, а придёт сосед — край соберётся заново */
function snap(w: World, k: number, cells: number[], cutY: number, bare: Job['bare'], solid: number): Job {
  if (wall[0] !== solid) wall = new Uint16Array(CH * CH).fill(solid);
  const [cx, cz] = ckXZ(k), c = w.chunks.get(k)!; let lo = Infinity, hi = -Infinity; for (const q of cells) { const b = Math.floor(q / 16); if (b < lo) lo = b; if (b > hi) hi = b; }
  const y0 = lo * SLAB - 1, H = (hi - lo + 1) * SLAB + 2, size = H * LAYER, i = spare.findIndex(b => b.length >= size), buf = i < 0 ? new Uint16Array(size) : spare.splice(i, 1)[0], has = new Uint8Array(H);
  const near = [-1, 0, 1].flatMap(dz => [-1, 0, 1].map(dx => w.chunks.get(ck(cx + dx, cz + dz)))), areas = [-1, 0, 1].flatMap(dz => [-1, 0, 1].map(dx => w.areas.get(ck(cx + dx, cz + dz))));
  for (let h = 0; h < H; h++) { const y = y0 + h, o = h * LAYER, own = c.layers.get(y), L = near.map(q => q ? q.layers.get(y) : wall), e = o + CH * CH; if (own) { has[h] = 1; buf.set(own, o); } else buf.fill(0, o, e);
    const row = (at: number, z: number, a?: Uint16Array, b?: Uint16Array, d?: Uint16Array) => { buf[at] = a ? a[z * 64 + 63] : 0; if (b) buf.set(b.subarray(z * 64, z * 64 + 64), at + 1); else buf.fill(0, at + 1, at + 65); buf[at + 65] = d ? d[z * 64] : 0; };
    row(e, 63, L[0], L[1], L[2]); row(e + 66, 0, L[6], L[7], L[8]); const W = L[3], E = L[5]; for (let z = 0; z < 64; z++) { buf[e + 132 + z] = W ? W[z * 64 + 63] : 0; buf[e + 196 + z] = E ? E[z * 64] : 0; } }
  return { id: ++n, x: cx, z: cz, y0, min: w.min, cutY, has, buf, cells, areas, bare };
}
// ─── ОЧЕРЕДЬ ───
/** завести по порту на поток; вторые концы — потокам */
export function openLines(count: number): MessagePort[] {
  lines = []; flying.clear(); return Array.from({ length: count }, () => { const { port1, port2 } = new MessageChannel(), l: Line = { port: port1, ver: 0, sent: 0, infos: 0, jobs: new Map() }; lines.push(l); port1.onmessage = e => got(l, e.data); return port2; });
}
/** потоков больше нет — собирать на странице */ export function closeLines() { for (const l of lines) l.port.close(); lines = []; for (const k of [...flying.keys()]) cancel(k, true); }
/** есть свободный поток (по две просьбы: чтобы не ждал следующую) */
const free = () => lines.reduce<Line | null>((b, l) => l.dead || l.jobs.size > 1 || b && b.jobs.size <= l.jobs.size ? b : l, null);
/** для сверки: всё собирать на странице */ export const pageOnly = { on: false };
/** есть ли кому отдать прямо сейчас */ export const idle = () => !!free();
export const canSend = (k: number) => !pageOnly.on && !own.has(k) && lines.some(l => !l.dead);
/** отдать клетки куска потоку; false — все заняты, спросить в другом кадре */
export function send(w: World, k: number, all: number[], s: Src, cutY: number, bare: Job['bare'], solid: number, /** эти — без граней (chunks.ts, deepOf) */ deep: Set<number> | null = null) {
  const l = free(); if (!l) return false; const t0 = performance.now(); learn(s); const cells = deep ? all.filter(q => !deep.has(q)) : all, job = snap(w, k, all, cutY, bare, solid); if (deep) { job.cells = cells; job.deep = [...deep]; } l.jobs.set(job.id, k); flying.set(k, { id: job.id, left: new Set(all), line: l, t: t0 }); l.port.postMessage({ more: more(l, s), job }, [job.buf.buffer as ArrayBuffer]);
  wait ??= setInterval(() => { const t = performance.now(); for (const f of flying.values()) if (t - f.t > 15000) { fail(f.line, 'сборка: поток молчит'); break; } if (!flying.size) { clearInterval(wait); wait = undefined; } }, 5000);
  jobStats.ms += performance.now() - t0; return true;
}
let note: (e: any) => void = console.error; export const onFail = (f: typeof note) => { note = f; };
function fail(l: Line, why: any) { note(why); l.dead = true; for (const k of [...flying.keys()]) if (flying.get(k)!.line === l) cancel(k, true); } // поток упал — его куски соберёт другой или страница
function got(l: Line, m: Done & { error?: string }) {
  const k = l.jobs.get(m.id); l.jobs.delete(m.id); if (m.error) return fail(l, m.error); jobStats.away += m.ms ?? 0; if (m.buf && spare.length < 4) spare.push(m.buf); if (k === undefined) return;
  const f = flying.get(k); if (f?.id !== m.id) { jobStats.lost++; return done(-1, null, new Set(), []); } flying.delete(k); if (m.odd) { own.add(k); return done(k, null, f.left, []); }
  const t0 = performance.now(); for (const p of m.parts!) p.mat = mats[p.mat]; const cells = unpack(m); jobStats.n++; done(k, cells, f.left, [...cells.keys()].filter(q => !f.left.has(q))); jobStats.ms += performance.now() - t0;
}
/** кусок уже в работе */ export const inWork = (k: number) => flying.has(k); export const working = () => flying.size;
/** клетки изменились (нет — весь кусок): то, что считает поток, для них устарело. back — собрать кусок заново */
export function cancel(k: number, back = false, ys?: Iterable<number> | null) { const f = flying.get(k); if (!f) return; if (ys) { for (const q of ys) f.left.delete(q); return; } flying.delete(k); if (back) done(k, null, f.left, []); }
