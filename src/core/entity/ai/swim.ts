// Руль пловцов (SmoothSwimmingMoveControl, SmoothSwimmingLookControl): дельфин, аксолотль, лягушка с головастиком
import { f32 } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import type { Brain } from './brain.ts';
import { DEG, atan2, clamp, towards, turnTo, wrap, yawTo } from './angles.ts';

const D = f32(Math.PI / 180);
/** в воде поворачивает плавно и плывёт, куда смотрит; fast — скорость вида, wet и dry — во сколько раз медленнее в воде и на суше, lifts — чуть всплывает */
export const swimmer = (fast: number, wet: number, dry: number, lifts: boolean) => (b: Brain) => {
  const { e } = b; if (lifts && e.water > 0) e.vy += .005; if (b.op !== 'move' || b.done()) { b.setSpeed(0); b.xxa = b.yya = 0; return; }
  const x = b.want[0] - e.x, y = b.want[1] - e.y, z = b.want[2] - e.z; if (x * x + y * y + z * z < f32(2.5000003e-7)) { b.zza = 0; return; }
  const to = yawTo(x, z); e.rot = e.yaw = e.head = turnTo(e.rot, to, 10); const v = f32(b.wantSpeed * fast);
  if (!(e.water > 0)) { b.setSpeed(f32(f32(v * f32(dry)) * f32(1 - Math.max(0, Math.min(1, f32(f32(Math.abs(wrap(f32(e.rot - to))) - 10) / 50)))))); return; }
  b.setSpeed(f32(v * f32(wet))); const h = Math.sqrt(x * x + z * z); if (Math.abs(y) > f32(1e-5) || Math.abs(h) > f32(1e-5)) e.pitch = towards(e.pitch, clamp(wrap(f32(-f32(atan2(y, h) * DEG))), 85), 5);
  const p = f32(e.pitch * D); b.zza = f32(mcos(p) * v); b.yya = f32(-msin(p) * v);
};
/** голова и тело — вместе; from — насколько голова отходит, прежде чем тело повернётся */
export function gaze(b: Brain, from: number) {
  const { e } = b;
  if (b.lookT > 0) {
    b.lookT--; const x = b.look[0] - e.x, y = b.look[1] - (e.y + b.eye), z = b.look[2] - e.z, h = Math.sqrt(x * x + z * z), eps = f32(1e-5);
    if (Math.abs(z) > eps || Math.abs(x) > eps) e.head = towards(e.head, f32(yawTo(x, z) + 20), b.lookSpeed); if (Math.abs(y) > eps || Math.abs(h) > eps) e.pitch = clamp(towards(e.pitch, f32(f32(-(atan2(y, h) * DEG)) + 10), b.lookPitch), 90); // setXRot: не дальше ±90
  } else { if (b.done()) e.pitch = towards(e.pitch, 0, 5); e.head = towards(e.head, e.yaw, b.lookSpeed); }
  const d = wrap(f32(e.head - e.yaw)); if (d < -from) e.yaw = f32(e.yaw - 4); else if (d > from) e.yaw = f32(e.yaw + 4);
}
