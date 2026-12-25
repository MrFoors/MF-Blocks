// Дракон в сценах: игрок бьёт по части тела («smite»), часть −1 — ближайший кристалл Края
import type { Core } from '../src/server/core.ts';
import { gateOrder } from '../src/core/structure/endIsland.ts';
/** [тик, "smite", x, y, z, урон, часть] */
export function smite(core: Core, a: number[]) {
  const [, , x, y, z, dmg, limb] = a, d = (e: any) => (e.x - x) ** 2 + (e.y - y) ** 2 + (e.z - z) ** 2, e = core.sim.filter(e => (e as any).type === (limb < 0 ? 'end_crystal' : 'ender_dragon')).sort((p, q) => d(p) - d(q))[0] as any;
  if (e) core.mobs.hurt(e, dmg, { limb: limb < 0 ? undefined : limb, player: true, dir: [x - e.x, z - e.z] });
}
/** [тик, "fight", убит, убивали раньше, y портала] — бой с центром в 0, 0, 0; число мира (столбы) — из записи */
export function fight(core: Core, a: number[], seed: string) { core.ends.start('scene', { at: [0, 0, 0], seed, portal: a[4], killed: !!a[2], before: !!a[3], gates: gateOrder(BigInt(seed)) }).exit(!!a[2]); }
/** [тик, "gem", x, y, z, 1] — кристалл Края; 1 — поставил игрок */
export function gem(core: Core, a: number[]) { const e = core.mobs.spawn('end_crystal', a[2], a[3], a[4])!; if (a[5]) core.ends.of(e)?.call(); }
