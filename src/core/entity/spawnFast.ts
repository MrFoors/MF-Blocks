// Модуль spawn.rs (WebAssembly): перебор мест, где мог бы появиться моб. Нет памяти мира (Store) или модуль не запустился — считает прежний код (roam в natural.ts)
import type { Store } from '../world/store.ts';
import { SPAWN_WASM } from './spawn.wasm.ts';

/** свой жребий появления мобов: s — его состояние; модуль и JS бросают по очереди, поэтому состояние лежит в памяти модуля */
export class Lot { s = new Uint32Array(1); constructor(seed: number) { this.s[0] = seed || 1; } /** xorshift32: простой, и в Rust он тот же */ next = () => { const { s } = this; let v = s[0]; v ^= v << 13; v ^= v >>> 17; v ^= v << 5; s[0] = v; return s[0] / 4294967296; }; int = (n: number) => Math.floor(this.next() * n); }
/** чем модуль пользуется из ядра */
export type Ground = { store: Store, lot: Lot, /** плотный ли номер состояния */ dense: (id: number) => boolean, /** где в памяти верхи столбцов куска 64×64 (0 — нет) */ tops: (cx: number, cz: number) => number };
type Calls = { top: (x: number, z: number) => number, dense: (id: number) => boolean, probe: (g: number, x: number, y: number, z: number, far: number) => number };
type Mod = { roam: (...a: number[]) => void, live: Uint8Array, tops: Uint32Array, now: Int32Array, h: Calls };
const MODS = new WeakMap<Store, Mod | null>(); let code: WebAssembly.Module | null | undefined;
function start(st: Store, lot: Lot): Mod | null {
  if (code === undefined) try { code = new WebAssembly.Module(Uint8Array.from(atob(SPAWN_WASM), c => c.charCodeAt(0))); } catch { code = null; } if (!code) return null;
  try { const m = {} as Mod, e = new WebAssembly.Instance(code, { env: { memory: st.memory, top: (x: number, z: number) => m.h.top(x, z), wall: (id: number) => +m.h.dense(id), probe: (g: number, x: number, y: number, z: number, d: number) => m.h.probe(g, x, y, z, d) } }).exports as any, seed = lot.s[0]; m.roam = e.roam;
    const look = () => { const b = st.memory.buffer; m.live = new Uint8Array(b, e.live(), 1024); m.tops = new Uint32Array(b, e.tops(), 1024); m.now = new Int32Array(b, e.now(), 16); lot.s = new Uint32Array(b, e.seed(), 1); }; look(); lot.s[0] = seed; st.moved.push(look); return m; } catch { return null; }
}
let off = false; /** прежний код вместо модуля — для сверки */ export const useSpawn = (on: boolean) => { off = !on; };
/** обойти чанки вокруг игрока; left — сколько мобов группы ещё можно (после появления — заново). false — модуля нет */
export function fastRoam(g: Ground, hero: { x: number, y: number, z: number }, range: number, min: number, home: number[] | null, live: (cx: number, cz: number) => boolean, top: Calls['top'], groups: number, left: (g: number) => number, probe: Calls['probe']): boolean {
  if (off || g.store.clash) return false; let m = MODS.get(g.store); if (m === undefined) MODS.set(g.store, m = start(g.store, g.lot)); if (!m) return false;
  const ox = (Math.floor(hero.x) >> 6) - 16, oz = (Math.floor(hero.z) >> 6) - 16; for (let a = 12; a <= 20; a++) for (let b = 12; b <= 20; b++) { const i = a * 32 + b, on = live((ox + a) * 4, (oz + b) * 4), at = on ? g.tops(ox + a, oz + b) : 0; m.live[i] = +on; m.tops[i] = at; } // стая уходит от места не дальше сорока блоков
  for (let i = 0; i < groups; i++) m.now[i] = left(i); const mod = m; m.h = { top, dense: g.dense, probe: (k, x, y, z, d) => { const r = probe(k, x, y, z, d); mod.now[k >> 2] = left(k >> 2); return r; } };
  m.roam(hero.x, hero.y, hero.z, range, groups, ox, oz, min, home ? 1 : 0, home?.[0] ?? 0, home?.[1] ?? 0, home?.[2] ?? 0); return true;
}
