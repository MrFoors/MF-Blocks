// Модуль path.rs (WebAssembly): поиск пути мобов и «видит ли моб цель». Не запустился или не берётся — считает прежний код (findPath в path.ts, blind в base.ts)
import { info } from '../../world/game.ts';
import { fluidOf } from '../../world/fluid.ts';
import type { World } from '../../world/world.ts';
import { blind, dims, MOVING, type Ent, type Get } from '../base.ts';
import type { Node, Path, Walker } from './path.ts';
import { PATH_WASM } from './path.wasm.ts';

const GOALS = 256, BOXES = 8192;
/** модуль одного мира: живёт в памяти его слоёв (world/store.ts) и читает блоки сам */
type Mod = { find: () => number, sight: (ax: number, ay: number, az: number, bx: number, by: number, bz: number, min: number) => number, moved: (bulk: number) => void, stride: (x: number, y: number, z: number, hw: number, ht: number, mx: number, my: number, mz: number, step: number, flags: number, min: number) => number, inp: Float64Array, out: Float64Array, /** ответ stride: сдвиг и клетка опоры */ went: Float64Array, ver: number, /** чья память о клетках сейчас в модуле */ last: unknown };
const MODS = new WeakMap<World, Mod | null>(); let code: WebAssembly.Module | null | undefined, off = false;
function start(w: World): Mod | null {
  const st = w.store; if (!st) return null; if (code === undefined) try { code = new WebAssembly.Module(Uint8Array.from(atob(PATH_WASM), c => c.charCodeAt(0))); } catch { code = null; } if (!code) return null;
  let kind!: Uint16Array, boxOf!: Uint32Array, box!: Float64Array, boxes = 0; /** где лежит форма: одна на все блоки с нею */ const at = new Map<number[][], number>();
  const learn = (id: number) => { const s = w.pal[id], i = info(s), f = fluidOf(s), c = i?.collision ?? []; let o = at.get(c); if (o === undefined) { if (boxes + c.length > BOXES) { off = true; o = 0; } else { o = boxes; for (const b of c) { box.set(b, boxes * 6); boxes++; } } if (c.length) at.set(c, o); }
    boxOf[id] = off ? 0 : o << 8 | c.length; kind[id] = (i?.path ?? 0) | (f ? f.t === 'water' ? 256 : 512 : 0) | (/^minecraft:(lily_pad|big_dripleaf)\b/.test(s) ? 1024 : 0) | 2048 | (/^minecraft:water\b/.test(s) ? 4096 : 0) | (/^minecraft:powder_snow\b/.test(s) ? 8192 : 0) | (c.some(b => b.some(v => v < -.5 || v > .5)) ? 16384 : 0); };
  try { const e = new WebAssembly.Instance(code, { env: { learn, memory: st.memory } }).exports as any, m: Mod = { find: e.find, sight: e.sight, moved: e.moved, stride: e.stride, inp: null!, out: null!, went: null!, ver: -1, last: null };
    const look = () => { const b = st.memory.buffer; kind = new Uint16Array(b, e.kinds(), 65536); boxOf = new Uint32Array(b, e.box_of(), 65536); box = new Float64Array(b, e.boxes(), BOXES * 6); m.inp = new Float64Array(b, e.inp(), 64 + GOALS * 3); m.out = new Float64Array(b, e.out(), 8 + 1024 * 8); m.went = new Float64Array(b, e.went(), 6); }; look(); st.moved.push(look); return m; } catch { return null; }
}
/** модуль этого мира, знающий о последних правках */
function modOf(w: World | undefined): Mod | null { if (off || !w) return null; let m = MODS.get(w); if (m === undefined) MODS.set(w, m = start(w)); if (!m || w.store!.clash || MOVING.any?.()) return null; if (m.ver !== w.ver) { m.ver = w.ver; m.moved(w.whole); m.last = null; } return m; }
/** упрётся ли взгляд из a в b в блок */
export function unseen(get: Get, minY: number, a: number[], b: number[]): boolean {
  const m = modOf(get.w as World | undefined); if (!m) return blind(get, minY, a, b); const r = m.sight(a[0], a[1], a[2], b[0], b[1], b[2], minY); return off ? blind(get, minY, a, b) : r === 1;
}
/** шаг сущности (move в base.ts): сдвиг m с учётом блоков, ступеньки и опоры. null — считать прежним кодом: едет поршень, рядом рыхлый снег, мир не в общей памяти */
export function fastStride(get: Get, minY: number, e: Ent, m: number[], push: boolean): { went: Float64Array, held: boolean } | null {
  if (!MOVING.floor && e.y + Math.min(0, m[1]) < minY + 3) return null; /* у бездны пола нет — модуль его ждёт */ const k = modOf(get.w as World | undefined); if (!k) return null; const [hw, ht] = dims(e), r = k.stride(e.x, e.y, e.z, hw, ht, m[0], m[1], m[2], e.step ?? 0, (e.step && !push ? 1 : 0) | (e.onGround ? 2 : 0) | (e.ledge ? 4 : 0), minY); if (r < 0 || off) return null; ANSWER.went = k.went; ANSWER.held = r === 1; return ANSWER;
}
const ANSWER = { went: null as unknown as Float64Array, held: false };
/** прежний код вместо модуля — для сверки */ export const usePath = (on: boolean) => { off = !on; };
/** путь или null — считать прежним кодом. costs — цены клеток по видам */
export function fastPath(w: Walker, costs: (t: number) => number, goals: number[][], reach: number, maxLen: number): Path | null {
  const m = goals.length > GOALS ? null : modOf(w.get.w as World | undefined), { e } = w; if (!m) return null;
  const p = m.inp, o = m.out, [hw, ht] = dims(e); p[0] = e.x; p[1] = e.y; p[2] = e.z; p[3] = hw; p[4] = ht; p[5] = Math.max(1.125, e.kind === 'mob' ? e.step ?? 0 : 0); p[6] = w.minY; p[7] = w.range; p[8] = maxLen; p[9] = reach; p[10] = w.drop ?? 3; p[11] = goals.length;
  p[12] = (e.onGround ? 1 : 0) | (w.inFluid ? 2 : 0) | (w.float ? 4 : 0) | (w.doors ? 8 : 0) | (w.fences ? 16 : 0) | (w.nav === 'amphi' ? 32 : 0) | (w.frogs ? 64 : 0) | (w.wades ? 128 : 0) | (w.flat ? 256 : 0) | (w.tied ? 512 : 0) | (w.nav === 'fly' ? 2048 : 0) | (w.nav === 'swim' ? 4096 : 0) | (w.breach ? 8192 : 0);
  if (w.tied) { p[13] = w.tied[0]; p[14] = w.tied[1]; p[15] = w.tied[2]; } let same = !!w.memo && w.memo === m.last; for (let t = 0; t < 27; t++) { const c = costs(t); if (p[20 + t] !== c) { same = false; p[20 + t] = c; } } if (same) p[12] += 1024; /* тот же моб в тот же ход: виды клеток помнятся с прошлого поиска */ m.last = w.memo ?? null; for (let i = 0, q = 64; i < goals.length; i++) { const c = goals[i]; p[q++] = c[0]; p[q++] = c[1]; p[q++] = c[2]; }
  const n = m.find(); if (n < 0 || off) { m.last = null; return null; } const nodes: Node[] = new Array(n); let from: Node | null = null;
  for (let i = 0, q = 8 * n; i < n; i++, q -= 8) from = nodes[i] = { x: o[q], y: o[q + 1], z: o[q + 2], i: -1, g: o[q + 5], h: 0, f: o[q + 7], from, closed: true, walked: o[q + 6], malus: o[q + 4], type: o[q + 3] };
  return { nodes, next: 0, target: goals[o[1]], ok: o[0] === 1 };
}
