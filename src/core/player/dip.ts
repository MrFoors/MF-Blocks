// Луч из глаз до воды (ClipContext.Fluid.SOURCE_ONLY): первый источник или залитый водой блок. Координаты игры: клетка x занимает [x, x + 1)
import { fluidOf } from '../world/fluid.ts';

export function dip(get: (x: number, y: number, z: number) => string | null | undefined, from: number[], dir: number[], far: number): number[] | null {
  for (let t = 0; t <= far; t += .02) { // ponytail: шагами; клетку, задетую самым углом (< 0.02), пропустит
    const p = from.map((v, i) => v + dir[i] * t), c = p.map(Math.floor), f = fluidOf(get(c[0], c[1], c[2]) ?? undefined);
    if (f?.t === 'water' && f.src && (p[1] - c[1] <= 8 / 9 || fluidOf(get(c[0], c[1] + 1, c[2]) ?? undefined)?.t === 'water')) return c;
  }
  return null;
}
