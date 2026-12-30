// Быстрый счёт плотности: модуль на Rust (noise.rs) и его память. Числа, которые он считает, лежат в этой памяти; чужие (место кончилось) считает прежний код density.ts.
// Не запустился (старый браузер, нет SIMD) — всё считает прежний код, числа те же: tests/worldgen-fast.test.ts
import type { Octave } from '../structure/endTerrain.ts';
import { useRust } from './rust.ts';
import { useDecor } from './decorFast.ts';
import { NOISE_WASM } from './noise.wasm.ts';

/** страниц по 64 КБ: занято бывает около 45 МБ, остальное система не отдаёт, пока не тронуто */ const PAGES = 1024, NEED = 16 * 16 * 384, FLAGS = NEED;
let buf: ArrayBuffer | null = null, bytes: Uint8Array, view: DataView, top = 0, needAt = 0, tried = false;
const spare = new Map<number, Float32Array[]>();
/** функции модуля; null — считает прежний код */ export let W: any = null;
/** запустить один раз — в том потоке, где считают плотность. */
export function start() {
  if (tried) return; tried = true;
  try {
    const memory = new WebAssembly.Memory({ initial: PAGES, maximum: PAGES }), raw = atob(NOISE_WASM), code = Uint8Array.from(raw, c => c.charCodeAt(0));
    const w = new WebAssembly.Instance(new WebAssembly.Module(code), { env: { memory } }).exports as any;
    buf = memory.buffer; bytes = new Uint8Array(buf); view = new DataView(buf); needAt = w.base() + 63 & ~63; top = needAt + NEED; W = w;
  } catch { W = null; }
}
/** прежний код вместо модуля — для сверки */ export const without = async <T>(run: () => Promise<T>): Promise<T> => { const w = W, r = useRust(null), d = useDecor(null); W = null; try { return await run(); } finally { W = w; useRust(r); useDecor(d); } };
/** место под n чисел: в памяти модуля, а кончилась — обычное */
export function alloc(n: number): Float32Array {
  const old = spare.get(n)?.pop(); if (old) return old; const size = n * 4 + 15 & ~15; if (!buf || top + size > buf.byteLength) return new Float32Array(n);
  const a = new Float32Array(buf, top, n); top += size; return a;
}
/** отметки «здесь нужно» — тоже в памяти модуля: их не приходится копировать на каждую октаву */ export function flags(n: number) { const a = alloc(FLAGS >= n ? FLAGS / 4 : n + 3 >> 2); return new Uint8Array(a.buffer, a.byteOffset, a.byteLength); }
/** больше не нужно: память модуля сама не освобождается, отдаём следующему */
export const release = (a: Float32Array | Uint8Array) => { if (a instanceof Float32Array && a.buffer === buf) { const l = spare.get(a.length); if (l) l.push(a); else spare.set(a.length, [a]); } };
/** лежат ли числа в памяти модуля — может ли он их считать */
export const ours = (a: Float32Array, b = a, c = a) => W !== null && a.buffer === buf && b.buffer === buf && c.buffer === buf;
/** сколько памяти занято — для проверки, что не растёт */ export const used = () => top;

const at = new WeakMap<object, number>();
/** октава в памяти модуля (Octave в noise.rs); 0 — места нет */
function layer(o: Octave & { smear: boolean }) {
  let a = at.get(o); if (a !== undefined) return a; if (top + 320 > buf!.byteLength) return 0; a = top; top += 320;
  [o.x, o.y, o.z, o.freq, o.fudge].forEach((v, i) => view.setFloat64(a! + i * 8, v, true)); view.setFloat32(a + 40, o.amp, true); view.setInt32(a + 44, +o.smear, true); bytes.set(o.p, a + 48); at.set(o, a); return a;
}
/** add() из density.ts; false — считать прежним кодом */
export function addFast(o: Octave & { smear: boolean }, out: Float32Array, v: { nx: number, ny: number, nz: number, x: number, y: number, z: number, sx: number, sy: number, sz: number }, xz: number, yy: number, need?: Uint8Array) {
  if (!ours(out) || v.ny > 2048 || need && out.length > NEED) return false; const l = layer(o); if (!l) return false;
  const mine = need?.buffer === buf; if (need && !mine) bytes.set(need.length > out.length ? need.subarray(0, out.length) : need, needAt);
  W.add(l, out.byteOffset, v.nx, v.ny, v.nz, v.x, v.y, v.z, v.sx, v.sy, v.sz, xz, yy, need ? mine ? need.byteOffset : needAt : 0); return true;
}
