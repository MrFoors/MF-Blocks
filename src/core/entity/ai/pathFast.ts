// Модуль path.rs (WebAssembly): поиск пути мобов и «видит ли моб цель». Не запустился или не берётся — считает прежний код (findPath в path.ts, blind в base.ts)
import { info } from '../../world/game.ts';
import { fluidOf } from '../../world/fluid.ts';
import { ck, type World } from '../../world/world.ts';
import { blind, dims, MOVING, type Get } from '../base.ts';
import type { Node, Path, Walker } from './path.ts';
import { PATH_WASM } from './path.wasm.ts';

const GOALS = 256, BOXES = 8192; type Mod = { find: () => number, sight: (ax: number, ay: number, az: number, bx: number, by: number, bz: number, min: number) => number, moved: (bulk: number) => void, revs: Uint32Array, forget: () => void, ids: Uint16Array, step: number, kind: Uint16Array, boxOf: Uint32Array, box: Float64Array, inp: Float64Array, out: Float64Array };
let M: Mod | null = null, tried = false, off = false, world: World | null = null, ver = -1, boxes = 0, /** чья память о клетках сейчас в модуле */ last: unknown = null; /** где лежит форма: одна на все блоки с нею */ let at = new Map<number[][], number>();
/** блоки участка 8×8×8 — модулю */
function sec(slot: number, sx: number, sy: number, sz: number) {
  const w = world!, x = sx << 3, y = sy << 3, z = sz << 3;
  const { ids, step } = M!, c = w.chunks.get(ck(sx >> 3, sz >> 3)); let p = slot * step; if (!c) { ids.fill(0, p, p + 512); return; }
  const from = (z & 63) << 6 | x & 63; for (let q = y; q < y + 8; q++, p += 64) { const l = q >= -64 ? c.a[q + 64] : c.layers.get(q); if (!l) { ids.fill(0, p, p + 64); continue; } for (let i = 0; i < 64; i++) ids[p + i] = l[from + ((i & 56) << 3) + (i & 7)]; }
}
function learn(id: number) {
  const s = world!.pal[id], i = info(s), f = fluidOf(s), c = i?.collision ?? []; let o = at.get(c); if (o === undefined) { if (boxes + c.length > BOXES) { off = true; o = 0; } else { o = boxes; for (const b of c) { M!.box.set(b, boxes * 6); boxes++; } } if (c.length) at.set(c, o); }
  M!.boxOf[id] = off ? 0 : o << 8 | c.length; M!.kind[id] = (i?.path ?? 0) | (f ? f.t === 'water' ? 256 : 512 : 0) | (/^minecraft:(lily_pad|big_dripleaf)\b/.test(s) ? 1024 : 0) | 2048 | (/^minecraft:water\b/.test(s) ? 4096 : 0);
}
function start() { tried = true;
  try { const e = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob(PATH_WASM), c => c.charCodeAt(0))), { env: { sec, learn } }).exports as any, b = e.memory.buffer;
    M = { find: e.find, sight: e.sight, moved: e.moved, revs: new Uint32Array(b, e.revs(), 16384), forget: e.forget, ids: new Uint16Array(b, e.ids(), e.step() / 2 * 2048), step: e.step() / 2, kind: new Uint16Array(b, e.kinds(), 65536), boxOf: new Uint32Array(b, e.box_of(), 65536), box: new Float64Array(b, e.boxes(), BOXES * 6), inp: new Float64Array(b, e.inp(), 64 + GOALS * 3), out: new Float64Array(b, e.out()) }; } catch { M = null; } }
/** модуль знает этот мир, и он свежий */
function ready(g: World) { if (world !== g) { world = g; ver = -1; at = new Map(); boxes = 0; M!.forget(); } if (ver !== g.ver) { ver = g.ver; M!.moved(g.revsTo(M!.revs)); last = null; } }
/** упрётся ли взгляд из a в b в блок */
export function unseen(get: Get, minY: number, a: number[], b: number[]): boolean {
  if (!tried) start(); const g = get.w as World | undefined; if (off || !M || !g || MOVING.any?.()) return blind(get, minY, a, b);
  ready(g); const r = M.sight(a[0], a[1], a[2], b[0], b[1], b[2], minY); return off ? blind(get, minY, a, b) : r === 1;
}
/** прежний код вместо модуля — для сверки */ export const usePath = (on: boolean) => { off = !on; };
/** путь или null — считать прежним кодом. costs — цены клеток по видам */
export function fastPath(w: Walker, costs: (t: number) => number, goals: number[][], reach: number, maxLen: number): Path | null {
  if (off) return null; if (!tried) start(); const g = w.get.w as World | undefined, { e } = w; if (!M || !g || goals.length > GOALS || MOVING.any?.()) return null;
  ready(g);
  const p = M.inp, o = M.out, [hw, ht] = dims(e); p[0] = e.x; p[1] = e.y; p[2] = e.z; p[3] = hw; p[4] = ht; p[5] = Math.max(1.125, e.kind === 'mob' ? e.step ?? 0 : 0); p[6] = w.minY; p[7] = w.range; p[8] = maxLen; p[9] = reach; p[10] = w.drop ?? 3; p[11] = goals.length;
  p[12] = (e.onGround ? 1 : 0) | (w.inFluid ? 2 : 0) | (w.float ? 4 : 0) | (w.doors ? 8 : 0) | (w.fences ? 16 : 0) | (w.nav === 'amphi' ? 32 : 0) | (w.frogs ? 64 : 0) | (w.wades ? 128 : 0) | (w.flat ? 256 : 0) | (w.tied ? 512 : 0) | (w.nav === 'fly' ? 2048 : 0) | (w.nav === 'swim' ? 4096 : 0) | (w.breach ? 8192 : 0);
  if (w.tied) { p[13] = w.tied[0]; p[14] = w.tied[1]; p[15] = w.tied[2]; } let same = !!w.memo && w.memo === last; for (let t = 0; t < 27; t++) { const c = costs(t); if (p[20 + t] !== c) { same = false; p[20 + t] = c; } } if (same) p[12] += 1024; /* тот же моб в тот же ход: виды клеток помнятся с прошлого поиска */ last = w.memo ?? null; for (let i = 0, q = 64; i < goals.length; i++) { const c = goals[i]; p[q++] = c[0]; p[q++] = c[1]; p[q++] = c[2]; }
  const n = M.find(); if (n < 0 || off) { last = null; return null; } const nodes: Node[] = new Array(n); let from: Node | null = null;
  for (let i = 0, q = 8 * n; i < n; i++, q -= 8) from = nodes[i] = { x: o[q], y: o[q + 1], z: o[q + 2], i: -1, g: o[q + 5], h: 0, f: o[q + 7], from, closed: true, walked: o[q + 6], malus: o[q + 4], type: o[q + 3] };
  return { nodes, next: 0, target: goals[o[1]], ok: o[0] === 1 };
}
