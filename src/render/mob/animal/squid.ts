// Спрут и светящийся спрут (SquidRenderer, SquidModel): наклон, вращение и щупальца считаются здесь по его ходу — ядро шлёт только начало толчка (64) и темноту (128)
import * as THREE from 'three';
import { STAND, T, lerp, sparks, state, type MobLook } from '../view.ts';

const { PI, sin, atan2, hypot, random } = Math, D = PI / 180, M = THREE.Matrix4;
const S = state(() => ({ beat: 0, t: 0, sp: .2 / (random() + 1), turn: 0, /** щупальца, наклон, поворот вокруг себя: сейчас и тик назад */ now: [0, 0, 0], was: [0, 0, 0] }));
const look = (glow: boolean): MobLook => ({
  layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'squid' + b, t: `squid/${glow ? 'glow_' : ''}squid${b}`, ...(glow && !(v.act & 128) ? { bright: true } : {}) }]; }, moves: () => true, built: () => sparks.inks?.(),
  tick: v => { // Squid.aiStep на клиенте
    const s = S(v), b = v.act & 64, dx = v.to.x - v.from.x, dy = v.to.y - v.from.y, dz = v.to.z - v.from.z; s.was = [...s.now]; s.t = Math.min(2 * PI, s.t + s.sp); if (b !== s.beat) { s.beat = b; s.t = 0; }
    if (sparks.wet?.(v.to.x + .5, v.to.y + .7, v.to.z + .5)) {
      if (s.t < PI) { const k = s.t / PI; s.now[0] = sin(k * k * PI) * PI * .25; s.turn = k > .75 ? 1 : s.turn * .8; } else { s.now[0] = 0; s.turn *= .99; }
      s.now[2] += PI * s.turn * 1.5; s.now[1] += (-atan2(hypot(dx, dz), dy) / D - s.now[1]) * .1;
    } else { s.now[0] = Math.abs(sin(s.t)) * PI * .25; s.now[1] += (-90 - s.now[1]) * .02; }
    if (glow && !v.dead) { const h = v.baby ? .5 : .8; sparks.glow?.(v.to.x + .5 + (random() * 2 - 1) * h * .6, v.to.y + .5 + random() * h, v.to.z + .5 + (random() * 2 - 1) * h * .6); }
  },
  pose: (v, { P, pt }) => {
    const s = S(v), [a, x, z] = s.now.map((n, i) => lerp(pt, s.was[i], n)); for (let i = 0; i < 8; i++) if (P['tentacle' + i]) P['tentacle' + i].rotation.x = a;
    v.inner.matrix.copy(T(0, v.baby ? .25 : .5, 0)).multiply(new M().makeRotationX(x * D)).multiply(new M().makeRotationY(z * D)).multiply(T(0, v.baby ? -.6 : -1.2, 0)).multiply(STAND); v.inner.matrixWorldNeedsUpdate = true; // setupRotations
  },
});
export const squid = look(false), glow_squid = look(true);
