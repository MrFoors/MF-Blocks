// Вредина (VexModel): крылья трепещут, в рывке выставляет меч и краснеет
import { held } from '../../player.ts';
import { wake } from '../../scene.ts';
import * as mc from '../../../core/assets/mc.ts';
import * as THREE from 'three';
import type { MobLook } from '../view.ts';

const RUSH = 512, { PI, cos } = Math, tex = (rush: number) => [{ m: 'vex', t: 'illager/vex' + (rush ? '_charging' : ''), bright: true }];
export const vex: MobLook = {
  layers: v => tex(v.act & RUSH), ahead: tex(1), moves: () => true,
  built: v => { // ItemInHandLayer после VexModel.translateToHand
    const at = new THREE.Group(), g = new THREE.Group(); at.scale.setScalar(.55); at.position.set(.75 * .55, -2.5 * .55, 1.25 * .55); g.rotation.set(-PI / 2, PI, 0, 'XYZ'); const o = new THREE.Group(); o.position.set(1, 2, -10); o.scale.setScalar(16); g.add(o); at.add(g); v.parts.right_arm.add(at);
    held('iron_sword', 'thirdperson_righthand').o.then(s => { o.add(s.clone()); wake(); }).catch(mc.noteErr);
  },
  pose: (v, { P, age }) => {
    const { body: b, right_arm: r, left_arm: l, right_wing: rw, left_wing: lw } = P, bob = cos(age * 5.5 * PI / 180) * .1, w = 1.0995574 + cos(age * .8) * PI / 180 * 16.2;
    r.rotation.set(0, 0, PI / 5 + bob); l.rotation.set(0, 0, -PI / 5 - bob); b.rotation.x = PI / 20;
    if (v.act & RUSH) { b.rotation.x = 0; r.rotation.set(PI * 7 / 6, PI / 12, -.47123888 - bob); }
    lw.rotation.set(.47123888, w, -.47123888); rw.rotation.set(.47123888, -w, .47123888);
  },
};
