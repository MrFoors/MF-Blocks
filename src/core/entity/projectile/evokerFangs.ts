// Клыки вызывателя (EvokerFangs): ждут в земле, выскакивают и на 8-м тике кусают всех, кроме хозяина и его своих
import { box, f32, type Ent } from '../base.ts';
import type { Shots } from './projectile.ts';
import type { Thrown } from './throw.ts';

export type Fangs = Thrown & { /** тиков до выхода; тиков осталось; куда смотрят */ warm: number, life: number, yaw: number };
export function tickFangs(w: Shots, e: Fangs) {
  if (--e.warm >= 0) return; const a = box(e), k = .2;
  if (e.warm === -8) for (const t of w.env.near?.([a[0] - k, a[1], a[2] - k, a[3] + k, a[4], a[5] + k]) ?? []) if (t.id !== e.own && !w.env.friends?.(e.own!, t)) w.env.hex?.(e, t, 6);
  if (e.warm === -1) { w.changed.add(e); w.env.sound?.(e, 'entity.evoker_fangs.attack', 1, Math.random() * .2 + .85); } // до этого их не видно
  if (--e.life < 0) w.remove(e);
}
export function fangs(w: Shots, own: Ent, x: number, y: number, z: number, a: number, warm: number) {
  const e = w.add<Fangs>({ own: own.id, ...w.base(w.taped('evoker_fangs')?.[0] ?? 0, x, y, z, [0, 0, 0]), kind: 'bottle', wet: false, what: 'evoker_fangs', fire: 0, wide: .25, tall: f32(.8), warm, life: 22, yaw: f32(a * f32(180 / f32(Math.PI))) });
  w.changed.delete(e); return e;
}
