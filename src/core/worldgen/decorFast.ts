// Модуль decor.rs (WebAssembly): рудные жилы. Не запустился — считает прежний код (Ore в ore.ts), мир тот же.
// Копия девяти чанков окна живёт в модуле всё время, пока чанк украшают: своё JS дописывает по журналу чанка (record), чужое модуль отдаёт списком. Копировать на каждую жилу было бы дороже самой жилы
import { DECOR_WASM } from './decor.wasm.ts';
import type { Palette, Region } from './chunk.ts';
import { WorldRandom } from './random.ts';
import { msin } from '../mth.ts';

const CELLS = 98304, KINDS = 64, MANY = 8192, BOX = 32768;
type Fast = { IDS: Uint16Array, CAN: Uint8Array, OUT: Uint16Array, RND: Int32Array, LOG: Uint32Array, vein(...a: number[]): number };
let D: Fast | null = null, tried = false;
/** вид руды в модуле: что во что меняется */
export type Kind = { targets: number, pal: Palette | null, turn: number, slot: number, /** сколько блоков палитры уже разобрано */ seen: number, /** ответ замен для блока, по два бита */ ask(id: number): number, /** «смотря по высоте» */ high(t: number, id: number, y: number): boolean, /** чем заменять */ out(): number[] };
const kinds: Kind[] = []; let turn = 0;
function start() { tried = true;
  try { const env = { high: (k: number, t: number, id: number, y: number) => +kinds[k].high(t, id, y) }, w = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob(DECOR_WASM), c => c.charCodeAt(0))), { env }).exports as any, b = w.memory.buffer; // память не растёт: около 3 МБ
    new Float32Array(b, w.sin(), 65536).set(Float32Array.from({ length: 65536 }, (_, i) => msin((i + .5) / 10430.378350470453)));
    D = { IDS: new Uint16Array(b, w.ids(), CELLS * 9), CAN: new Uint8Array(b, w.can(), KINDS * MANY), OUT: new Uint16Array(b, w.out(), KINDS * 4), RND: new Int32Array(b, w.rnd(), 4), LOG: new Uint32Array(b, w.log(), BOX * 2), vein: w.vein };
  } catch { D = null; } }
/** прежний код вместо модуля — для сверки; вернёт, что было */ export function useDecor(d: Fast | null) { if (!tried) start(); const was = D; D = d; return was; }

let now: Region | null = null; const upto = new Int32Array(9), tall = new Int32Array(9).fill(384);
/** копия окна — как сейчас у JS */
function sync(d: Fast, w: Region) {
  for (let i = 0; i < 9; i++) { const c = w.around[i], at = i * CELLS;
    if (now !== w) { const h = c.filled; d.IDS.set(c.ids.subarray(0, h << 8), at); if (h < tall[i]) d.IDS.fill(0, at + (h << 8), at + (tall[i] << 8)); tall[i] = h; }
    else if (upto[i] !== c.logged) { c.since(upto[i], (q, id) => { d.IDS[at + q] = id; }); if (c.filled > tall[i]) tall[i] = c.filled; }
    upto[i] = c.logged; }
  now = w;
}
/** жила целиком; null — считать прежним кодом */
export function vein(k: Kind, w: Region, rnd: unknown, n: number, lose: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, xs: number, ys: number, zs: number, sx: number, sy: number): boolean | null {
  if (!tried) start(); const d = D, pal = w.around[4].pal; if (!d || !(rnd instanceof WorldRandom) || n > 256 || pal.list.length > MANY || (sx + 2) * (sx + 2) * (sy + 2) > BOX || !w.around.every(c => c.recording && c.ids.length === CELLS)) return null;
  if (k.pal !== pal || k.turn !== turn) { if (kinds.length === KINDS) { kinds.length = 0; turn++; } k.slot = kinds.push(k) - 1; k.turn = turn; k.pal = pal; k.seen = 0; d.OUT.set(k.out(), k.slot * 4); }
  for (; k.seen < pal.list.length; k.seen++) d.CAN[k.slot * MANY + k.seen] = k.seen < 2 ? 0 : k.ask(k.seen);
  sync(d, w); rnd.save(d.RND); const c = d.vein(k.slot, k.targets, n, lose, x0, x1, y0, y1, z0, z1, xs, ys, zs, sx, sy, w.cx * 16 - 16, w.cz * 16 - 16); rnd.load(d.RND); if (!c) return false;
  const { LOG } = d; for (let i = 0; i < c * 2; i += 2) { const q = LOG[i], j = q / CELLS | 0; w.around[j].put(q - j * CELLS, LOG[i + 1]); } for (let i = 0; i < 9; i++) upto[i] = w.around[i].logged; return true;
}
