// Модуль land.rs (WebAssembly) и его память: вода под землёй, насыпи под постройками и поверхность (surface.rs). Не запустился — считает прежний код (aquifer.ts, beard.ts, surface.ts), числа те же: tests/worldgen-fast.test.ts
import { LAND_WASM } from './land.wasm.ts';

/** что редко и требует формул мира, модуль спрашивает у того, чей сейчас чанк */
export type Asked = { place3(gx: number, gy: number, gz: number, out: Int32Array, o: number): void, level3(x: number, y: number, z: number): { level: number, type: number }, wall3(x: number, y: number, z: number): number };
type Fast = { P: Float32Array, IDS: Uint16Array, MARKS: Uint32Array, KERNEL: Float32Array, AT: Int32Array, LEVEL: Int32Array, KIND: Int32Array, /** таблицы поверхности */ T: Uint8Array[] } & Record<'begin' | 'each' | 'bury' | 'cave' | 'wrap' | 'end' | 'water' | 'one' | 'fill' | 'octaves' | 'dot' | 'solo' | 'carve' | 'barrier', (...a: number[]) => number> & { surface(ox: number, min: number, oz: number, water: number, lava: number, rows: number, zoom: bigint, deep: number): number } & { memory: WebAssembly.Memory };
/** null — считает прежний код */ export let R: Fast | null = null; let tried = false, who: Asked | null = null;
/** о чём поверхность спрашивает у JS: рудная жила и холод */ export const ground: { vein(k: number, x: number, y: number, z: number): number, cold(biome: number, x: number, y: number, z: number): boolean } = { vein: () => -1, cold: () => false };
/** чей чанк в модуле */ export const owner = () => who, own = (a: Asked) => { who = a; };
/** запустить один раз — в том потоке, где создают землю */
export function startRust(kernel: Float32Array) {
  if (tried) return; tried = true;
  try {
    const code = Uint8Array.from(atob(LAND_WASM), c => c.charCodeAt(0)); let r: Fast;
    const env = { place: (i: number, x: number, y: number, z: number) => who!.place3(x, y, z, r.AT, i * 3), wall: (x: number, y: number, z: number) => who!.wall3(x, y, z), decide: (i: number) => { const { AT } = r, f = who!.level3(AT[i * 3], AT[i * 3 + 1], AT[i * 3 + 2]); r.LEVEL[i] = f.level; r.KIND[i] = f.type; }, vein: (k: number, x: number, y: number, z: number) => ground.vein(k, x, y, z), cold: (b: number, x: number, y: number, z: number) => +ground.cold(b, x, y, z) };
    const w = new WebAssembly.Instance(new WebAssembly.Module(code), { env }).exports as any, b = w.memory.buffer; // память не растёт: всё место — заранее, около 2 МБ
    r = { ...w, P: new Float32Array(b, w.p(), 98304), IDS: new Uint16Array(b, w.ids(), 98304), MARKS: new Uint32Array(b, w.marks(), 98304), KERNEL: new Float32Array(b, w.kernel(), 13824), AT: new Int32Array(b, w.at(), 3072), LEVEL: new Int32Array(b, w.level(), 1024), KIND: new Int32Array(b, w.kind(), 1024), T: Array.from({ length: 9 }, (_, i) => new Uint8Array(b, w.table(i))) }; r.KERNEL.set(kernel); R = r;
  } catch { R = null; }
}
type Layer = { p: Uint8Array, x: number, y: number, z: number, freq: number, amp: number, smear: boolean };
/** слои шума — в памяти модуля: с какого начинаются; −1 — не вошли */ const kept = new WeakMap<Layer[], number>(); let laid = 0; const LAYERS = 512, SIZE = 296;
/** место слоёв шума в памяти модуля; −1 — не вошли */
export function lay(l: Layer[]) {
  let i = kept.get(l);
  if (i === undefined) { if (laid + l.length > LAYERS || l.some(o => o.smear)) i = -1; else { i = laid; laid += l.length; const b = R.memory.buffer, v = new DataView(b), a = new Uint8Array(b); l.forEach((o, n) => { const q = R!.octaves() + (i! + n) * SIZE; [o.x, o.y, o.z, o.freq].forEach((k, j) => v.setFloat64(q + j * 8, k, true)); v.setFloat32(q + 32, o.amp, true); a.set(o.p.subarray(0, 256), q + 40); }); } kept.set(l, i); }
  return i;
}
/** шум в точке; NaN — считать прежним кодом */
export function dotFast(l: Layer[], x: number, y: number, z: number) { if (!R) return NaN; const i = lay(l); return i < 0 ? NaN : R.dot(i, l.length, x, y, z); }
/** прежний код вместо модуля — для сверки; вернёт, что было */ export function useRust(r: Fast | null) { const was = R; R = r; return was; }
