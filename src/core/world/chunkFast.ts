// Модуль chunk.rs (WebAssembly): распаковка пришедшего куска и перебор клеток проснувшегося. Нет памяти мира (Store) или модуль не запустился — считает прежний код (World.decode, Core.rouse)
import type { Store } from './store.ts';
import { CHUNK_WASM } from './chunk.wasm.ts';

type Mod = { blank(n: number): void, decode(len: number, out: number): number, tally(toc: number, layers: number): void, scan(toc: number, layers: number, first: number): number,
  runs: Uint16Array, map: Uint16Array, rt: Uint8Array, num: Int32Array, cols: Int32Array, kind: Uint16Array, out: Uint32Array, sizes: Uint32Array, ys: Int32Array, /** сколько номеров уже в kind */ known: number };
const MODS = new WeakMap<Store, Mod | null>(); let code: WebAssembly.Module | null | undefined;
/** в этом ли куске клетка «x,y,z»: без новых строк — уходит кусок, и спрашивают десятки тысяч ключей */
export function inChunk(key: string, cx: number, cz: number) {
  let i = 0, n = 0, c = 0; const neg = key.charCodeAt(0) === 45; if (neg) i = 1; for (; (c = key.charCodeAt(i)) !== 44; i++) n = n * 10 + c - 48; if ((neg ? -n : n) >> 6 !== cx) return false;
  let p = 1, z = 0; for (i = key.length - 1; (c = key.charCodeAt(i)) >= 48; i--) { z += (c - 48) * p; p *= 10; } return (c === 45 ? -z : z) >> 6 === cz;
}
let off = false; /** прежний код вместо модуля — для сверки */ export const useChunk = (on: boolean) => { off = !on; };
export function chunkMod(st: Store | null): Mod | null {
  if (!st || off) return null; let m = MODS.get(st); if (m !== undefined) return m;
  if (code === undefined) try { code = new WebAssembly.Module(Uint8Array.from(atob(CHUNK_WASM), c => c.charCodeAt(0))); } catch { code = null; }
  try { const e = new WebAssembly.Instance(code!, { env: { memory: st.memory } }).exports as any; m = { blank: e.blank, decode: e.decode, tally: e.tally, scan: e.scan, known: 0 } as Mod; const q = m;
    const look = () => { const b = st.memory.buffer; q.runs = new Uint16Array(b, e.at(0), 8192); q.map = new Uint16Array(b, e.at(1), 65536); q.rt = new Uint8Array(b, e.at(2), 65536); q.num = new Int32Array(b, e.at(3), 65536); q.cols = new Int32Array(b, e.at(4), 16); q.kind = new Uint16Array(b, e.at(5), 65536); q.out = new Uint32Array(b, e.at(6), 1 << 17); q.sizes = new Uint32Array(b, e.at(7), 4); q.ys = new Int32Array(b, e.at(8), 1024); };
    look(); st.moved.push(look); } catch { m = null; } MODS.set(st, m!); return m!;
}
/** сколько в куске клеток каждого номера (n — сколько номеров в палитре); null — модуля нет */
export function tally(st: Store | null, c: { layers: Map<number, unknown>, toc?: number }, n: number): Int32Array | null {
  const m = chunkMod(st); if (!m || !c.toc || n > 65536 || c.layers.size > 1024) return null; let k = 0; for (const y of c.layers.keys()) m.ys[k++] = y; m.blank(n); m.tally(c.toc, k); return m.num;
}
/** что делать проснувшемуся куску: клетки x, y, z подряд. near — у скольких первых растений смотреть вокруг (Grow.seed) */
export function scanChunk(st: Store | null, c: { x: number, z: number, layers: Map<number, unknown>, toc?: number }, kinds: Uint8Array, sort: (id: number) => number, n: number): { lava: number[], grow: number[], near: number, self: number[] } | null {
  const m = chunkMod(st); if (!m || !c.toc || n > 65536 || c.layers.size > 1024) return null; for (; m.known < n; m.known++) m.kind[m.known] = kinds[m.known] | sort(m.known) << 8;
  let k = 0; for (const y of c.layers.keys()) m.ys[k++] = y; if (m.scan(c.toc, k, 2000)) return null; const [a, b, d, e] = m.sizes, X = c.x * 64, Z = c.z * 64;
  const list = (from: number, to: number) => { const o = new Array<number>((to - from) * 3); for (let i = from, j = 0; i < to; i++) { const v = m.out[i], q = v & 4095; o[j++] = X + (q & 63); o[j++] = m.ys[v >> 12]; o[j++] = Z + (q >> 6); } return o; };
  return { lava: list(0, a), grow: list(a, d), near: b - a, self: list(d, e) };
}
