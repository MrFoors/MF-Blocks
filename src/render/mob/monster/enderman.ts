// Эндермен (EndermanModel): длинные руки и ноги машут вдвое слабее; несёт блок — руки вперёд; зол — рот открыт и дрожит
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { meshes } from '../../ents.ts';
import { wake } from '../../scene.ts';
import { T, attach, portalSparks, type MobLook, type Pose, type View } from '../view.ts';
import { bobArms, humanoid } from '../pose.ts';

const CREEPY = 16, { PI, cos, sin } = Math, D = PI / 180, M = THREE.Matrix4;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * cos(2 * PI * Math.random());
/** блок в руках (CarriedBlockLayer) */
function carry(v: View) {
  const s = v.coat, at = v.inner, old = at.getObjectByName('carry'); if (old) at.remove(old); if (!s) return;
  Promise.resolve(mc.template(s)).then(t => {
    if (!t || v.coat !== s || at.getObjectByName('carry')) return; const o = meshes(t); o.name = 'carry';
    attach(at, o, T(0, .6875, -.75), new M().makeRotationX(20 * D), new M().makeRotationY(45 * D), T(.25, .1875, .25), new M().makeScale(-.5, -.5, .5), new M().makeRotationY(90 * D), T(.5, .5, .5)); wake();
  }).catch(mc.noteErr);
}
/** HumanoidModel.setupAttackAnimation */
function strike({ P, sw }: Pose) {
  const y = sin(Math.sqrt(sw) * PI * 2) * .2, R = P.right_arm, L = P.left_arm; P.body.rotation.y = y; R.position.set(-cos(y) * 5, R.position.y, sin(y) * 5); L.position.set(cos(y) * 5, L.position.y, -sin(y) * 5);
  R.rotation.y += y * 3; L.rotation.y += y; L.rotation.x += y; R.rotation.x -= sin((1 - (1 - sw) ** 4) * PI) * 1.2 + sin(sw * PI) * -(P.head.rotation.x - .7) * .75; R.rotation.z += sin(sw * PI) * -.4;
}
export const enderman: MobLook = {
  layers: () => [{ m: 'enderman', t: 'enderman/enderman' }, { m: 'enderman', t: 'enderman/enderman_eyes', glow: true }],
  built: carry, changed: (v, was) => { if (v.coat !== was.coat) carry(v); }, tick: v => portalSparks(v, .6, 2.9, .25), moves: () => true,
  frame: v => { if (v.act & CREEPY) { v.obj.position.x += gauss() * .02; v.obj.position.z += gauss() * .02; } }, // EndermanRenderer.getRenderOffset
  pose: (v, p) => {
    const { P } = p; humanoid(p); bobArms(p); if (p.sw) strike(p);
    for (const n of ['right_arm', 'left_arm', 'right_leg', 'left_leg']) P[n].rotation.x = Math.max(-.4, Math.min(.4, P[n].rotation.x * .5));
    if (v.coat) { P.right_arm.rotation.set(-.5, P.right_arm.rotation.y, .05); P.left_arm.rotation.set(-.5, P.left_arm.rotation.y, -.05); }
    if (v.act & CREEPY) { P.head.position.y -= 5; P.hat.position.y += 5; }
  },
};
