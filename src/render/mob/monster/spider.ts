// Паук и пещерный паук (SpiderModel): глаза светятся, умирая, падает на спину
import type { MobLook, Pose, View } from '../view.ts';

const { PI, cos, sin } = Math;
function pose(_v: View, { P, a, spd }: Pose) {
  for (const [n, ph] of [['hind_leg', 0], ['middle_hind_leg', PI], ['middle_front_leg', PI / 2], ['front_leg', PI * 1.5]] as const) {
    const y = -(cos(a * 2 + ph) * .4) * spd, z = Math.abs(sin(a + ph) * .4) * spd; for (const [s, k] of [['right_', 1], ['left_', -1]] as const) { const r = P[s + n].rotation; r.y += k * y; r.z += k * z; }
  }
}
export const spider: MobLook = { layers: () => [{ m: 'spider', t: 'spider/spider' }, { m: 'spider', t: 'spider/spider_eyes', glow: true }], pose, onBack: true };
export const cave_spider: MobLook = { ...spider, layers: () => [{ m: 'cave_spider', t: 'spider/cave_spider' }, { m: 'cave_spider', t: 'spider/spider_eyes', glow: true }] };
