// Морозный лёд (FrostedIceBlock) от сапог с «Ледоходом»: через 3–6 секунд начинает таять — где светло и мало соседей, быстрее; растаял — вода
import { DIRS, K, next, type Block } from './block.ts';
import type { Redstone } from '../redstone.ts';

const ice = (r: Redstone, x: number, y: number, z: number) => r.get(x, y, z)?.startsWith('minecraft:frosted_ice') ?? false;
const few = (r: Redstone, x: number, y: number, z: number, n: number) => DIRS.filter(d => ice(r, ...next(x, y, z, d))).length < n;
const between = (r: Redstone, a: number, b: number) => a + r.roll(b - a + 1);
/** растаял сосед: лёд, у которого не осталось и двух, тает следом (neighborChanged) */
const fall = (r: Redstone, x: number, y: number, z: number) => { for (const d of DIRS) { const p = next(x, y, z, d); if (ice(r, ...p) && few(r, ...p, 2)) melt(r, ...p); } };
function melt(r: Redstone, x: number, y: number, z: number) { const dry = r.arid?.(x, y, z); r.setBlockAndUpdate(x, y, z, dry ? null : 'minecraft:water[level=0]'); if (!dry) { r.onLiquid?.(x, y, z); fall(r, x, y, z); } }
const ageOf = (s: string) => +(/age=(\d)/.exec(s)?.[1] ?? 0);
/** slightlyMelt: на ступень тоньше; true — растаял */
function thin(r: Redstone, x: number, y: number, z: number) { const s = r.get(x, y, z)!, a = ageOf(s); if (a < 3) { r.setQuiet(K(x, y, z), `minecraft:frosted_ice[age=${a + 1}]`); return false; } melt(r, x, y, z); return true; }
export const frostedIce: Block = {
  arrive: (r, _x, _y, _z, _i, k) => r.schedule(k, between(r, 60, 120)), removed: (r, x, y, z) => fall(r, x, y, z),
  tick: (r, x, y, z, i, k) => {
    if ((r.roll(3) === 0 || few(r, x, y, z, 4)) && (r.onGlow?.(x, y, z) ?? 15) > 10 - +i.p.age && thin(r, x, y, z)) { // светлее 11 − возраст − затенение (1)
      for (const d of DIRS) { const p = next(x, y, z, d); if (ice(r, ...p) && !thin(r, ...p)) r.schedule(K(...p), between(r, 20, 40)); } return;
    }
    r.schedule(k, between(r, 20, 40));
  },
};
