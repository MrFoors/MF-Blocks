// Мёд (HoneyBlock): по его стене сползают
const f32 = Math.fround;
/** HoneyBlock.doSlideMovement: сползает по стене из мёда — не быстрее 0,05 за тик, падение не в счёт; true — сползает */
export function slide(e: { x: number, y: number, z: number, vx: number, vy: number, vz: number, onGround: boolean, fall?: number }, half: number, x: number, y: number, z: number) {
  const old = e.vy / f32(.98) + .08; if (e.onGround || e.y > y + .9375 - 1e-7 || old >= -.08) return false;
  const far = .4375 + half; if (!(Math.abs(x + .5 - e.x) + 1e-7 > far || Math.abs(z + .5 - e.z) + 1e-7 > far)) return false;
  if (old < -.13) { const k = -.05 / old; e.vx *= k; e.vz *= k; } e.vy = (-.05 - .08) * f32(.98); e.fall = 0; return true;
}
