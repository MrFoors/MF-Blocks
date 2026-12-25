// Дракон в сценах: игрок бьёт по части тела («smite»), часть −1 — ближайший кристалл Края
import type { Core } from '../src/server/core.ts';
/** [тик, "smite", x, y, z, урон, часть] */
export function smite(core: Core, a: number[]) {
  const [, , x, y, z, dmg, limb] = a, d = (e: any) => (e.x - x) ** 2 + (e.y - y) ** 2 + (e.z - z) ** 2, e = core.sim.filter(e => (e as any).type === (limb < 0 ? 'end_crystal' : 'ender_dragon')).sort((p, q) => d(p) - d(q))[0] as any;
  if (e) core.mobs.hurt(e, dmg, { limb: limb < 0 ? undefined : limb, player: true, dir: [x - e.x, z - e.z] });
}
