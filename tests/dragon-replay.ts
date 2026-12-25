// Дракон в сценах: игрок бьёт по части тела («smite»), часть −1 — ближайший кристалл Края
import type { Core } from '../src/server/core.ts';
import { gateOrder } from '../src/core/structure/endIsland.ts';
/** [тик, "smite", x, y, z, урон, часть] */
export function smite(core: Core, a: number[]) {
  const [, , x, y, z, dmg, limb] = a, d = (e: any) => (e.x - x) ** 2 + (e.y - y) ** 2 + (e.z - z) ** 2, e = core.sim.filter(e => (e as any).type === (limb < 0 ? 'end_crystal' : 'ender_dragon')).sort((p, q) => d(p) - d(q))[0] as any;
  if (e) core.mobs.hurt(e, dmg, { limb: limb < 0 ? undefined : limb, player: true, dir: [x - e.x, z - e.z] });
}
/** [тик, "fight", убит, убивали раньше, y портала] — бой с центром в 0, 0, 0; число мира (столбы) — из записи */
export function fight(core: Core, a: number[], seed: string) {
  for (const e of core.sim as any[]) if (e.type === 'ender_dragon') e.mem = { ...e.mem, den: [0, 0, 0] }; // дракон сцены («beast») — дракон этого боя: игра берёт любого в мире
  const env = (core.tnt as any).env, { drops, pop } = env; // добыча взрыва выпадает с шансом 1/сила: сколько — из записи
  env.drops = (x: number, y: number, z: number, s: string, r: number) => /torch/.test(s) ? [{ id: 'minecraft:torch', count: 1 }] : drops(x, y, z, s, r);
  env.pop = (x: number, y: number, z: number, it: any) => { const g = (core.items.replay as any)?.[0]; if (g) pop(x, y, z, { ...it, count: +String(g[8]).split(':')[1] }); };
  core.ends.start('scene', { at: [0, 0, 0], seed, portal: a[4], killed: !!a[2], before: !!a[3], gates: gateOrder(BigInt(seed)) }).exit(!!a[2]);
}
/** [тик, "gem", x, y, z, 1] — кристалл Края; 1 — поставил игрок */
export function gem(core: Core, a: number[]) { const e = core.mobs.spawn('end_crystal', a[2], a[3], a[4])!; if (a[5]) core.ends.of(e)?.call(); }
/** портал выхода в игре уносит в другой мир всё, что его коснулось; у нас другого мира нет — вещи остаются. Для сверки — убрать, как игра */
export function leave(core: Core) {
  core.rules.fire = false; core.fluids.fireOn = false; // без игроков рядом огонь в игре не тикает (canSpreadFireAround)
  for (const e of [...core.sim]) { if (e.kind !== 'item' && e.kind !== 'xp') continue; const w = e.kind === 'item' ? .125 : .25, y = Math.floor(e.y);
    for (let x = Math.floor(e.x - w); x <= Math.floor(e.x + w); x++) for (let z = Math.floor(e.z - w); z <= Math.floor(e.z + w); z++) if (!e.removed && core.world.at(x, y, z) === 'minecraft:end_portal' && e.y < y + .75 && e.y + w * 2 > y + .375) e.kind === 'item' ? core.items.remove(e as any) : core.xp.remove(e); }
}
