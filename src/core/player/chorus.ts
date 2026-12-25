// Плод хоруса (TeleportRandomlyConsumeEffect): до 16 попыток в коробке 16×16×16 вокруг; куда встать — решает warpSpot (LivingEntity.randomTeleport)
export function chorus(at: number[], rnd: () => number, top: number, floor: number, spot: (x: number, y: number, z: number) => number | null): number[] | null {
  for (let i = 0; i < 16; i++) { const x = at[0] + (rnd() - .5) * 16, y = Math.max(floor, Math.min(top, at[1] + (rnd() - .5) * 16)), z = at[2] + (rnd() - .5) * 16, to = spot(x, y, z); if (to !== null) return [x, to, z]; }
  return null;
}
