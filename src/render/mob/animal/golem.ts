// Железный голем (IronGolemModel: руки и ноги — треугольной волной, переваливается; трещины; мак в руке) и снежный (SnowGolemModel: тыква на голове)
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { meshes } from '../../ents.ts';
import { wake } from '../../scene.ts';
import { STAND, T, attach, state, type Layer, type MobLook, type View } from '../view.ts';
import { crossed } from './mooshroom.ts';

const S = state(() => ({ /** тиков до конца удара; сколько ударов показано; тиков с маком */ hit: 0, hits: -1, flower: 0 }));
const M = THREE.Matrix4, D = Math.PI / 180, wave = (v: number, n: number) => (Math.abs(v % n - n * .5) - n * .25) / (n * .25);
const crack = (n: number): Layer => ({ m: 'iron_golem', t: 'iron_golem/iron_golem_crackiness_' + ['', 'low', 'medium', 'high'][n], over: 1, lift: 1 });

/** мак (IronGolemFlowerLayer) */
function poppy(v: View) {
  const arm = v.parts.right_arm; (mc.texture('block/poppy') as Promise<THREE.Texture>).then(map => {
    if (v.parts.right_arm !== arm) return; const o = new THREE.Mesh(crossed(), new THREE.MeshLambertMaterial({ map, alphaTest: .1, side: THREE.DoubleSide })); o.name = 'poppy'; o.visible = !!(v.act & 64);
    attach(arm, o, T(-1.1875, 1.0625, -.9375), T(.5, .5, .5), new M().makeScale(.5, .5, .5), new M().makeRotationX(-90 * D), T(-.5, -.5, -.5)); wake();
  }).catch(mc.noteErr);
}
export const iron_golem: MobLook = {
  layers: v => [{ m: 'iron_golem', t: 'iron_golem/iron_golem' }, ...+v.coat ? [crack(+v.coat)] : []], ahead: [crack(1), crack(2), crack(3)], built: poppy, moves: v => S(v).hit > 0 || !!(v.act & 64),
  tick: v => { const s = S(v); if (s.hits < 0) s.hits = v.hits; if (s.hits !== v.hits) { s.hits = v.hits; s.hit = 10; } else if (s.hit > 0) s.hit--; s.flower = v.act & 64 ? s.flower > 0 ? s.flower - 1 : 400 : 0; },
  pose: (v, { P, pt, pos, spd }) => {
    const s = S(v), R = P.right_arm.rotation, L = P.left_arm.rotation, w = 1.5 * wave(pos, 13), flower = P.right_arm.getObjectByName('poppy'); if (flower) flower.visible = !!(v.act & 64);
    if (s.hit > 0) R.x = L.x = -2 + 1.5 * wave(s.hit - pt, 10); else if (s.flower > 0) { R.x = -.8 + .025 * wave(s.flower, 70); L.x = 0; } else { R.x = (-.2 + w) * spd; L.x = (-.2 - w) * spd; }
    P.right_leg.rotation.x = -w * spd; P.left_leg.rotation.x = w * spd;
    v.inner.matrix.copy(STAND); if (spd >= .01) v.inner.matrix.premultiply(new M().makeRotationZ(6.5 * D * (Math.abs((pos + 6) % 13 - 6.5) - 3.25) / 3.25)); // setupRotations
  },
};
/** тыква на голове (SnowGolemHeadLayer) */
function pumpkin(v: View) {
  const head = v.parts.head; if (v.coat === '-') return; Promise.resolve(mc.template('minecraft:carved_pumpkin[facing=north]')).then(t => {
    if (!t || v.parts.head !== head || v.coat === '-' || head.getObjectByName('pumpkin')) return; const o = meshes(t); o.name = 'pumpkin'; attach(head, o, T(0, -.34375, 0), new M().makeRotationY(Math.PI), new M().makeScale(.625, -.625, -.625)); wake();
  }).catch(mc.noteErr);
}
export const snow_golem: MobLook = {
  layers: () => [{ m: 'snow_golem', t: 'snow_golem/snow_golem' }], built: pumpkin, changed: (v, was) => { if (v.coat !== was.coat) { const o = v.parts.head?.getObjectByName('pumpkin'); if (o) v.parts.head.remove(o); if (v.parts.head) pumpkin(v); } },
  pose: (_v, { P }) => {
    const y = P.upper_body.rotation.y = P.head.rotation.y * .25, s = Math.sin(y), c = Math.cos(y); P.left_arm.rotation.y = y; P.right_arm.rotation.y = y + Math.PI;
    P.left_arm.position.x = c * 5; P.left_arm.position.z = -s * 5; P.right_arm.position.x = -c * 5; P.right_arm.position.z = s * 5;
  },
};
