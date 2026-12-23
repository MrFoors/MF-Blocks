// Арбалет: заряжается (CROSSBOW_CHARGE) и заряжен (CROSSBOW_HOLD)
import { RY, T, drawn, lerp, type ItemPose } from './pose.ts';

const { PI } = Math;
export const crossbow: ItemPose = {
  both: true, models: ['crossbow_pulling_0', 'crossbow_pulling_1', 'crossbow_pulling_2'], model: u => 'crossbow_pulling_' + (u.t / 25 >= 1 ? 2 : u.t / 25 >= .58 ? 1 : 0),
  third: (u, { ra, la }) => { const k = Math.min(1, u.t / 25); ra.y = -.8; ra.x = -.97079635; la.y = lerp(k, .4, .85); la.x = lerp(k, -.97079635, -PI / 2); }, // animateCrossbowCharge
  first: (m, u) => drawn(m, T(-.4785682, -.094387, .05731531), -11.935, 65.3, u.t, Math.min(1, u.t / 25)),
};
export const loaded: ItemPose = {
  both: true, models: ['crossbow_arrow'], model: () => 'crossbow_arrow',
  third: (_u, { ra, la, hx, hy }) => { ra.y = -.3 + hy; la.y = .6 + hy; ra.x = -PI / 2 + hx + .1; la.x = -1.5 + hx; }, // animateCrossbowHold
  first: m => { m.multiply(T(-.641864, 0, 0)).multiply(RY(10)); }, // посередине
};
