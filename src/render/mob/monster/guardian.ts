// Страж и древний страж (GuardianModel, GuardianRenderer): шипы, хвост, глаз следит за целью или камерой, луч
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { cam } from '../../scene.ts';
import { lerp, sparks, state, type MobLook, type Pose, type View } from '../view.ts';

const { PI, sin, cos, random: R } = Math, GOES = 512;
const X = [0, 0, 8, -8, -8, 8, 8, -8, 0, 0, 8, -8], Y = [-8, -8, -8, -8, 0, 0, 0, 0, 8, 8, 8, 8], Z = [8, -8, 0, 0, -8, -8, 8, 8, 8, -8, 0, 0];
const S = state(() => ({ tail: R(), tailO: 0, whip: 0, spikes: 1, spikesO: 1, /** тиков светит */ t: 0, beam: null as THREE.Mesh | null }));
const wet = (v: View) => !sparks.wet || sparks.wet(v.to.x + .5, v.to.y + .7, v.to.z + .5);
const eyeY = (v: View) => v.type === 'guardian' ? .425 : .99875, long = (v: View) => v.type === 'guardian' ? 80 : 60;
function tick(v: View) { // Guardian.aiStep на клиенте
  const s = S(v), water = wet(v), goes = !!(v.act & GOES); s.tailO = s.tail; s.spikesO = s.spikes; if (v.dead) return;
  s.whip = !water ? 2 : goes ? s.whip < .5 ? 4 : s.whip + (.5 - s.whip) * .1 : s.whip + (.125 - s.whip) * .2; s.tail += s.whip; s.spikes = !water ? R() : goes ? s.spikes * .75 : s.spikes + (1 - s.spikes) * .06;
  if (v.coat) s.t = Math.min(long(v), s.t + 1); else s.t = 0; const to = v.coat ? aim(v) : null; if (!to) return;
  const a = [v.to.x, v.to.y + eyeY(v), v.to.z], d = [to.x - a[0], to.y - a[1], to.z - a[2]], l = Math.hypot(...d), k = s.t / long(v); for (let q = R(); q < l;) { q += 1.8 - k + R() * (1.7 - k); sparks.bubble?.(a[0] + d[0] / l * q + .5, a[1] + d[1] / l * q + .5, a[2] + d[2] / l * q + .5); }
}
/** середина цели луча (координаты сцены) */
const aim = (v: View) => sparks.middle?.(+v.coat) ?? null;
let paint: Promise<THREE.Texture> | null = null;
/** луч: две скрещённые полосы и крышка; полосы бегут, цвет разгорается (renderBeam) */
function frame(v: View, pt: number) {
  const s = S(v), to = v.coat && !v.dead ? aim(v) : null; if (!to) { if (s.beam) s.beam.visible = false; return; }
  if (!s.beam) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(36), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(24), 2)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]);
    const m = new THREE.MeshBasicMaterial({ alphaTest: .1, side: THREE.DoubleSide, visible: false }), b = s.beam = new THREE.Mesh(g, m); b.frustumCulled = false; b.rotation.order = 'YXZ'; b.position.y = eyeY(v); v.obj.add(b);
    (paint ??= (mc.texture('entity/guardian/guardian_beam') as Promise<THREE.Texture>).then(t => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.needsUpdate = true; return c; })).then(t => { m.map = t; m.visible = true; m.needsUpdate = true; }).catch(e => { paint = null; mc.noteErr(e); });
  }
  const b = s.beam, time = s.t + pt, k = Math.min(1, time / long(v)) ** 2, p = v.obj.position; b.visible = true; const w = new THREE.Vector3(to.x - p.x, to.y - p.y - eyeY(v), to.z - p.z), len = w.length() + 1; w.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), -v.obj.rotation.y);
  b.rotation.set(Math.acos(w.y), PI / 2 - Math.atan2(w.z, w.x), 0); (b.material as THREE.MeshBasicMaterial).color.setRGB((64 + k * 191) / 255, (32 + k * 191) / 255, (128 - k * 64) / 255, THREE.SRGBColorSpace);
  const rot = time * -.075, at = (a: number, r: number, y: number) => [cos(rot + a) * r, y, sin(rot + a) * r], lo = -1 + time * .5 % 1, hi = lo + len * 2.5, u = .4999, cap = Math.floor(time) % 2 ? 0 : .5, q = PI / 4;
  const pos = [at(PI, .2, len), at(PI, .2, 0), at(0, .2, 0), at(0, .2, len), at(PI / 2, .2, len), at(PI / 2, .2, 0), at(PI * 1.5, .2, 0), at(PI * 1.5, .2, len), at(q * 3, .282, len), at(q, .282, len), at(q * 7, .282, len), at(q * 5, .282, len)].flat();
  const uv = [u, hi, u, lo, 0, lo, 0, hi, u, hi, u, lo, 0, lo, 0, hi, .5, cap + .5, 1, cap + .5, 1, cap, .5, cap].map((n, i) => i % 2 ? 1 - n : n), A = b.geometry.attributes; (A.position.array as Float32Array).set(pos); (A.uv.array as Float32Array).set(uv); A.position.needsUpdate = A.uv.needsUpdate = true;
}
function pose(v: View, { P, pt, age }: Pose) {
  const s = S(v), back = (1 - lerp(pt, s.spikesO, s.spikes)) * .55, w = sin(lerp(pt, s.tailO, s.tail)) * PI * .05;
  for (let i = 0; i < 12; i++) { const k = 1 + cos(age * 1.5 + i) * .01 - back; P['spike' + i]?.position.set(X[i] * k, 16 + Y[i] * k, Z[i] * k); }
  for (let i = 0; i < 3; i++) if (P['tail' + i]) P['tail' + i].rotation.y = w * (i + 1); if (!P.eye) return;
  const p = v.obj.position, to = (v.coat && aim(v)) || cam.position, a = lerp(pt, v.headO, v.head) * PI / 180, t = lerp(pt, v.pitchO, v.pitch) * PI / 180, dx = p.x - to.x, dz = p.z - to.z, l = Math.hypot(dx, dz) || 1; P.eye.position.y = to.y > p.y + eyeY(v) ? 0 : 1; // куда смотрит зрачок
  const dot = (-sin(a) * dz / l - cos(a) * dx / l) * cos(t); P.eye.position.x = Math.sqrt(Math.abs(dot)) * 2 * Math.sign(dot); // yRot(π/2): (x, z) → (z, −x)
}
const look = (t: string): MobLook => ({ layers: () => [{ m: t, t: 'guardian/' + t.replace(/^elder_guardian$/, 'guardian_elder') }], pose, tick, frame, moves: () => true });
export const guardian = look('guardian'), elder_guardian = look('elder_guardian');
