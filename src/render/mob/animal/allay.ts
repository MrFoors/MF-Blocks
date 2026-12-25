// Тихоня (AllayModel): машет крыльями, парит, держит предмет перед собой, у проигрывателя раскачивается и кружится
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { held } from '../../player.ts';
import { wake } from '../../scene.ts';
import { lerp, state, type MobLook, type View } from '../view.ts';

const DANCE = 64, { PI, cos, min } = Math, D = PI / 180;
const S = state(() => ({ /** поворот рук и место предмета в них */ arm: null as THREE.Group | null, at: null as THREE.Group | null, item: '', /** держит: 0…5; танцует тиков; кружится: 0…15 — сейчас и тик назад */ hold: 0, holdO: 0, dance: 0, spin: 0, spinO: 0 }));
function put(v: View) {
  const s = S(v), at = s.at, k = v.coat; if (!at || s.item === k) return; s.item = k; at.clear(); wake(); if (!k) return; const it = JSON.parse(k);
  held(mc.fromComp(it.id.replace('minecraft:', ''), it.components ?? null), 'thirdperson_righthand').o.then(o => { if (s.at === at && s.item === k) { at.clear(); at.add(o.clone()); wake(); } }).catch(mc.noteErr);
}
const spins = (n: number) => n % 55 < 15;
export const allay: MobLook = {
  layers: () => [{ m: 'allay', t: 'allay/allay', veil: true, bright: true }], moves: () => true, changed: put,
  built: v => { // ItemInHandLayer после AllayModel.translateToHand
    const s = S(v), arm = new THREE.Group(), g = new THREE.Group(), at = new THREE.Group(); arm.position.set(0, 1, 3); arm.scale.setScalar(.7); g.position.x = 1; g.rotation.set(-PI / 2, PI, 0, 'XYZ'); at.position.set(1, 2, -10); at.scale.setScalar(16); g.add(at); arm.add(g); v.parts.body.add(arm); s.arm = arm; s.at = at; s.item = ''; put(v);
  },
  tick: v => {
    const s = S(v); s.holdO = s.hold; s.hold = Math.max(0, min(5, s.hold + (v.coat ? 1 : -1))); if (!(v.act & DANCE)) { s.dance = s.spin = s.spinO = 0; return; }
    s.dance++; s.spinO = s.spin; s.spin = Math.max(0, min(15, s.spin + (spins(s.dance) ? 1 : -1)));
  },
  pose: (v, { P, pt, pos, spd, age }) => {
    const s = S(v), { root: R, head: H, body: B, right_arm: ra, left_arm: la, right_wing: rw, left_wing: lw } = P, fly = min(spd / .3, 1), idle = 1 - fly, hold = lerp(pt, s.holdO, s.hold) / 5, flap = cos(age * 20 * D + pos) * PI * .15 + spd, bob = age * 9 * D;
    if (v.act & DANCE) { const c = cos(age * 8 * D + spd), q = lerp(pt, s.spinO, s.spin) / 15; if (spins(s.dance)) R.rotation.y = PI * 4 * q; R.rotation.z = c * 16 * D * (1 - q); H.rotation.set(0, c * 30 * D * (1 - q), c * 14 * D * (1 - q)); }
    rw.rotation.x = lw.rotation.x = .43633232 * (1 - fly); rw.rotation.y = -PI / 4 + flap; lw.rotation.y = PI / 4 - flap; B.rotation.x = fly * PI / 4; R.position.y += cos(bob) * .25 * idle;
    const up = hold * lerp(fly, -PI / 3, -1.134464), out = .43633232 - cos(bob + PI * 1.5) * PI * .075 * idle * (1 - hold); ra.rotation.set(up, .27925268 * hold, out); la.rotation.set(up, -.27925268 * hold, -out); if (s.arm) s.arm.rotation.x = up;
  },
};
