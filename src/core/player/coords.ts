// Координаты и блок из команды: разбирает commands.ts, а считает и ядро (server/order.ts) — поэтому отдельно от дерева команд
/** координаты: число, «~» — от себя, «^» — по взгляду (Vec3Argument, LocalCoordinates) */
export type Coords = { local: boolean, v: { rel: boolean, n: number }[] };
/** где это: at — ноги, look — поворот и наклон в градусах, как в игре (WorldCoordinates, LocalCoordinates) */
export function point(c: Coords, at: number[], [yaw, pitch]: number[]): [number, number, number] {
  if (!c.local) return c.v.map((q, i) => q.rel ? at[i] + q.n : q.n) as [number, number, number];
  const R = Math.PI / 180, a = (yaw + 90) * R, b = -pitch * R, u = (-pitch + 90) * R, f = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)], up = [Math.cos(a) * Math.cos(u), Math.sin(u), Math.sin(a) * Math.cos(u)], left = [-(f[1] * up[2] - f[2] * up[1]), -(f[2] * up[0] - f[0] * up[2]), -(f[0] * up[1] - f[1] * up[0])], [l, h, w] = c.v.map(q => q.n);
  return [0, 1, 2].map(i => at[i] + f[i] * w + up[i] * h + left[i] * l) as [number, number, number];
}
/** блок и только названные свойства; name — без «minecraft:» */
export type BlockIn = { name: string, props: Record<string, string> };
