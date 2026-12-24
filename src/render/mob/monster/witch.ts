// Ведьма (WitchModel): водит носом; пьёт — зелье у носа (WitchItemLayer)
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { held } from '../../player.ts';
import { wake } from '../../scene.ts';
import { T, attach, state, type MobLook, type View } from '../view.ts';

const S = state(() => ({ at: null as THREE.Group | null, speed: Math.floor(Math.random() * 10) * .01 })), { PI, sin, cos } = Math, D = PI / 180;
const HUE: Record<string, string> = { swiftness: '33ebff', healing: 'f82423', fire_resistance: 'ff9900', water_breathing: '98dac0' };
function cup(v: View) { const at = S(v).at; if (!at) return; at.clear(); const id = v.coat; if (id) held('potion#c' + HUE[id], 'ground').o.then(o => { if (v.coat === id && S(v).at === at) { at.clear(); at.add(o.clone()); wake(); } }).catch(mc.noteErr); }
export const witch: MobLook = {
  layers: () => [{ m: 'witch', t: 'witch/witch' }], moves: () => true, changed: cup,
  built: v => { const at = S(v).at = new THREE.Group(), r = (x: number, z = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x * D, 0, z * D)); attach(v.parts.nose, at, T(.0625, .25, 0), r(0, 180), r(140), r(0, 10), r(180)); cup(v); },
  pose: (v, { P, a, spd, age }) => {
    const c = cos(a) * .7 * spd, n = P.nose; P.right_leg.rotation.x = c; P.left_leg.rotation.x = -c;
    n.rotation.x = sin(age * S(v).speed) * 4.5 * D; n.rotation.z = cos(age * S(v).speed) * 2.5 * D; if (v.coat) { n.position.set(0, 1, -1.5); n.rotation.x = -.9; }
  },
};
