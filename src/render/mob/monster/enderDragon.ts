// Дракон Края (EnderDragonModel, EnderDragonRenderer): шея, хвост и наклон — по последним 64 тикам полёта, крылья машут тем реже, чем быстрее летит;
// луч от кристалла, что лечит; умирает — рассыпается дырами и светит лучами
import { litPatch } from '../../lit.ts';
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { GameRandom } from '../../../core/random.ts';
import { PARTS, PHASE, bones, sits } from '../../../core/entity/monster/enderDragon.ts';
import { STAND, T, attach, lerp, sparks, state, wrap, type MobLook, type View } from '../view.ts';
import { aim, beam, bob, type Beam } from '../beam.ts';

const D = Math.PI / 180, { sin, cos, max, min, floor, random: R } = Math, gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * cos(2 * Math.PI * R());
type Rays = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
const S = state(() => ({ past: [] as [number, number][], at: 0, flap: 0, flapO: 0, /** тик фазы */ t: 0, ray: null as Beam | null, rays: null as Rays | null, melt: null as THREE.MeshLambertMaterial | null, hole: { value: 1 }, mask: { value: null as THREE.Texture | null }, melted: false }));
const phase = (v: View) => v.act >> 10, info = (v: View) => { const [gem, dying, egg] = v.coat.split(':'); return { gem: gem ? +gem : null, dying: +dying, egg: egg ? egg.split(',').map(Number) : null }; };
const past = (v: View, n: number) => { const s = S(v); return s.past[s.at - n & 63]; };
/** место и поворот n тиков назад — между кадрами */
const back = (v: View, n: number, pt: number): [number, number] => { const a = past(v, n), b = past(v, n + 1); return [lerp(pt, b[0], a[0]), b[1] + pt * wrap(a[1] - b[1])]; };
function record(v: View) { const s = S(v); if (!s.past.length) s.past = Array.from({ length: 64 }, () => [v.to.y, v.yaw]); s.at = s.at + 1 & 63; s.past[s.at] = [v.to.y, v.yaw]; }
/** коробки частей (координаты сцены) — по ним бьёт игрок */
export function dragonBoxes(v: View) { if (!S(v).past.length) return []; const o = v.obj.position, l = bones(v.yaw, 0, n => past(v, n), sits(phase(v))); return PARTS.map(([, w, h], i) => { const x = o.x + l[i][0], y = o.y + l[i][1], z = o.z + l[i][2]; return new THREE.Box3(new THREE.Vector3(x - w / 2, y, z - w / 2), new THREE.Vector3(x + w / 2, y + h, z + w / 2)); }); }

/** лучи смерти (submitRays): вырастают из груди, случайное — всегда одно и то же */
function shine(g: THREE.BufferGeometry, k: number) {
  const od = min(k > .8 ? (k - .8) / .2 : 0, 1), r = new GameRandom(432n), pos: number[] = [], col: number[] = [], q = new THREE.Quaternion(), all = new THREE.Quaternion(), e = new THREE.Euler(), a = () => r.float() * Math.PI * 2, c = Math.sqrt(3) / 2;
  const turn = (x: number, y: number, z: number) => all.multiply(q.setFromEuler(e.set(x, y, z, 'XYZ')));
  for (let i = floor((k + k * k) / 2 * 60); i > 0; i--) {
    turn(a(), a(), a()); turn(a(), a(), a() + k * Math.PI / 2); const l = r.float() * 20 + 5 + od * 10, w = r.float() * 2 + 1 + od * 2, p = [[-c * w, l, -.5 * w], [c * w, l, -.5 * w], [0, l, w]].map(v => new THREE.Vector3(...v as [number, number, number]).applyQuaternion(all));
    for (const [m, n] of [[0, 1], [1, 2], [2, 0]]) { pos.push(0, 0, 0, ...p[m].toArray(), ...p[n].toArray()); col.push(1, 1, 1, 1 - od, 1, 0, 1, 0, 1, 0, 1, 0); }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
}
/** DISSOLVE: пиксель пропадает, когда яркость меньше, чем у него в маске */
function melting(v: View) {
  const s = S(v), body = v.meshes[0]?.[1][0] as THREE.MeshLambertMaterial | undefined; if (!body || s.melt) return s.melt; const m = s.melt = body.clone();
  (mc.texture('entity/enderdragon/dragon_exploding') as Promise<THREE.Texture>).then(t => { s.mask.value = t; dress(v); }).catch(mc.noteErr);
  m.onBeforeCompile = (h, r) => { litPatch(h, r); h.uniforms.uMask = s.mask; h.uniforms.uHole = s.hole; h.fragmentShader = 'uniform sampler2D uMask; uniform float uHole;\n' + h.fragmentShader.replace('#include <alphatest_fragment>', 'if (uHole < texture2D(uMask, vMapUv).a) discard;\n#include <alphatest_fragment>'); }; m.customProgramCacheKey = () => 'dragon-melt'; return m;
}
function dress(v: View) { const s = S(v); if (!s.melt || !s.mask.value || !info(v).dying) return; for (const m of v.meshes) if (m[1][0] !== m[1][1]) m[0].material = s.melt; } // глаза (у них один материал) не тают
function tick(v: View) {
  const s = S(v), p = phase(v), { dying, gem: _ } = info(v), { x, y, z } = v.to; if (!s.past.length) record(v); s.flapO = s.flap; s.t++;
  const boom = (big: boolean) => sparks.blast?.(x + .5 + (R() - .5) * 8, y + 2.5 + (R() - .5) * 4, z + .5 + (R() - .5) * 8, big);
  if (dying) { boom(false); if (dying >= 180) boom(true); if (s.rays) shine(s.rays.geometry, dying / 200); return; }
  const go = Math.hypot(v.to.x - v.from.x, v.to.z - v.from.z), f = .2 / (go * 10 + 1) * 2 ** (v.to.y - v.from.y); s.flap += sits(p) ? .1 : v.act & 512 ? f * .5 : f; record(v);
  if (cos(s.flapO * 2 * Math.PI) <= -.3 && cos(s.flap * 2 * Math.PI) >= -.3) sparks.beat?.(x + .5, y + .5, z + .5); // onFlap
  if (p === PHASE.dying) { if (s.t % 10 === 0) boom(true); return; } if (p !== PHASE.landing && !(p === PHASE.flame && s.t < 10 && s.t % 2 === 0)) return;
  const h = bones(v.yaw, 0, n => past(v, n), sits(p))[0], tilt = p === PHASE.landing ? -45 / max(near(v), 1) : -45, c = cos(tilt * D), look = [-sin(v.yaw * D) * c, -sin(tilt * D), cos(v.yaw * D) * c]; // пасть дышит вперёд и вниз
  for (let i = 0; i < 8; i++) for (let j = p === PHASE.landing ? 5 : 0; j < 6; j++) sparks.breath?.(x + .5 + h[0] + gauss() / 2, y + .5 + h[1] + .5 + gauss() / 2, z + .5 + h[2] + gauss() / 2, p === PHASE.landing ? [-look[0] * .08 + v.to.x - v.from.x, -look[1] * .3 + v.to.y - v.from.y, -look[2] * .08 + v.to.z - v.from.z] : [-look[0] * .08 * j, -look[1] * .6, -look[2] * .08 * j]);
}
/** насколько далеко до портала (садится или взлетает) — в четвертях */
const near = (v: View) => { const e = info(v).egg; return e ? ((e[0] + .5 - v.to.x - .5) ** 2 + (e[1] + .5 - v.to.y - .5) ** 2 + (e[2] + .5 - v.to.z - .5) ** 2) / 4 : 1e9; };
function frame(v: View, pt: number) {
  const s = S(v); if (!s.past.length) record(v); const { gem, dying } = info(v), a = dying ? 0 : pt, age = v.age + pt; v.obj.rotation.set(0, -back(v, 7, a)[1] * D, 0);
  const at = gem === null || dying ? null : sparks.where?.(gem); if (!at) { if (s.ray) s.ray.visible = false; } else { if (!s.ray) v.obj.add(s.ray = beam()); aim(s.ray, new THREE.Vector3(0, 2, 0), at.sub(v.obj.position).add(new THREE.Vector3(0, 2 + bob(age), 0)), age, v.obj); }
  if (dying && !s.rays && v.parts.root) { s.rays = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); s.rays.frustumCulled = false; shine(s.rays.geometry, dying / 200); attach(v.inner, s.rays, T(0, -1, -2)); }
  if (dying && !s.melted && v.meshes.length) { s.melted = true; melting(v); } s.hole.value = 1 - (dying + pt) / 200;
}
/** в модели один и тот же позвонок — это шея и хвост */
export const ender_dragon: MobLook = {
  layers: () => [{ m: 'ender_dragon', t: 'enderdragon/dragon' }, { m: 'ender_dragon', t: 'enderdragon/dragon_eyes', glow: true }], moves: () => true, tick, frame, dress,
  changed: (v, was) => { if (was.act >> 10 !== phase(v)) S(v).t = 0; },
  pose: (v, { P, pt }) => {
    const s = S(v); if (!s.past.length) return; const { dying } = info(v), a = dying ? 0 : pt, h = (n: number) => back(v, n, a), p = phase(v), root = P.root, K = 1.5;
    const t = lerp(dying ? 1 : pt, s.flapO, s.flap) * Math.PI * 2; P.jaw.rotation.x = (sin(t) + 1) * .2; let b = sin(t - 1) + 1; b = (b * b + b * 2) * .05; root.position.set(0, (b - 2) * 16, -48); root.rotation.x = b * 2 * D;
    const g = near(v), lift = (i: number, from: number, to: number) => p === PHASE.landing || p === PHASE.takeoff ? i / max(g, 1) : sits(p) ? i : i === 6 ? 0 : to - from;
    const st = h(6), h5 = h(5), r2 = wrap(h5[1] - h(10)[1]), rot = wrap(h5[1] + r2 / 2); let { x, y, z } = P.neck0.position;
    for (let i = 0; i < 5; i++) { const q = h(5 - i), n = P['neck' + i]; n.rotation.y = wrap(q[1] - st[1]) * D * K; n.rotation.x = cos(i * .45 + t) * .15 + lift(i, st[0], q[0]) * D * K * 5; n.rotation.z = -wrap(q[1] - rot) * D * K; n.position.set(x, y, z);
      x -= sin(n.rotation.y) * cos(n.rotation.x) * 10; y += sin(n.rotation.x) * 10; z -= cos(n.rotation.y) * cos(n.rotation.x) * 10; }
    const c = h(0); P.head.position.set(x, y, z); P.head.rotation.set(wrap(lift(6, st[0], c[0])) * D * K * 5, wrap(c[1] - st[1]) * D, -wrap(c[1] - rot) * D); P.body.rotation.z = -r2 * K * D;
    P.left_wing.rotation.set(.125 - cos(t) * .2, -.25, -(sin(t) + .125) * .8); P.left_wing_tip.rotation.z = (sin(t + 2) + .5) * .75; P.right_wing.rotation.set(P.left_wing.rotation.x, .25, -P.left_wing.rotation.z); P.right_wing_tip.rotation.z = -P.left_wing_tip.rotation.z;
    for (const k of ['left', 'right']) { P[k + '_hind_leg'].rotation.x = 1 + b * .1; P[k + '_hind_leg_tip'].rotation.x = .5 + b * .1; P[k + '_hind_foot'].rotation.x = P[k + '_front_foot'].rotation.x = .75 + b * .1; P[k + '_front_leg'].rotation.x = 1.3 + b * .1; P[k + '_front_leg_tip'].rotation.x = -.5 - b * .1; }
    let w = 0; const e = h(11); ({ x, y, z } = P.tail0.position);
    for (let i = 0; i < 12; i++) { const q = h(12 + i), n = P['tail' + i]; w += sin(i * .45 + t) * .05; n.rotation.y = (wrap(q[1] - e[1]) * K + 180) * D; n.rotation.x = w + (q[0] - e[0]) * D * K * 5; n.rotation.z = wrap(q[1] - rot) * D * K; n.position.set(x, y, z);
      y += sin(n.rotation.x) * 10; z -= cos(n.rotation.y) * cos(n.rotation.x) * 10; x -= sin(n.rotation.y) * cos(n.rotation.x) * 10; }
    v.inner.matrix.makeRotationX((h5[0] - h(10)[0]) * 10 * D).multiply(T(0, 0, 1)).multiply(STAND); v.inner.matrixWorldNeedsUpdate = true;
  },
};
