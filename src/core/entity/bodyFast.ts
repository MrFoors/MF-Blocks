// Модуль body.rs (WebAssembly): кто из мобов рядом. Не запустился — считает прежний код (close в body.ts)
import { BODY_WASM } from './body.wasm.ts';

/** сколько мобов вмещает таблица */ export const CROWD = 4096;
export type Body = { /** таблица мобов: x, z и полширины */ spots: Float64Array, wide: Float64Array, /** ответ near — номера по порядку */ out: Uint16Array, /** до кого по x и z не больше far (own = 1 — и его полширины) из первых n; ответ — сколько их */ near: (x: number, z: number, far: number, own: number, n: number) => number };
let R: Body | null = null, tried = false;
function start() { tried = true;
  try { const w = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob(BODY_WASM), c => c.charCodeAt(0)))).exports as any, b = w.memory.buffer; R = { spots: new Float64Array(b, w.spots(), CROWD * 2), wide: new Float64Array(b, w.wide(), CROWD), out: new Uint16Array(b, w.out(), CROWD), near: w.near }; } catch { R = null; } }
/** модуль, если он есть */ export const bodyFast = () => { if (!tried) start(); return R; };
/** прежний код вместо модуля — для сверки; вернёт, что было */ export function useBody(r: Body | null) { const was = bodyFast(); R = r; return was; }
