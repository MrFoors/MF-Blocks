// Лиса (FoxModel, FoxRenderer, FoxHeldItemLayer): сидит, спит клубком, крадётся, прыгает, торчит из снега; добыча — в пасти
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { dropObj } from '../../ents.ts';
import { wake } from '../../scene.ts';
import { STAND, T, lerp, state, type MobLook, type View } from '../view.ts';
import { play } from '../anim.ts';
import { quadruped } from '../pose.ts';

const SITS = 32, KEEN = 64, POUNCE = 128, STUCK = 256, SLEEPS = 512, CROUCH = 1024, { PI, cos } = Math, D = PI / 180, M = THREE.Matrix4;
const S = state(() => ({ /** наклон головы, пригнулась: сейчас и тик назад */ keen: 0, keenO: 0, low: 0, lowO: 0, mouth: null as THREE.Group | null, item: '', leg: 0 }));
function bite(v: View) {
  const s = S(v), item = v.coat.split(':')[1] ?? '', g = s.mouth; if (!g || s.item === item) return; s.item = item; g.clear(); if (!item) return;
  dropObj(item, 'ground').then(o => { if (s.mouth !== g || s.item !== item) return; o.position.y -= o.userData.lift ?? 0; g.add(o); wake(); }).catch(mc.noteErr);
}
export const fox: MobLook = {
  layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'fox' + b, t: `fox/fox${v.coat.startsWith('snow') ? '_snow' : ''}${v.act & SLEEPS ? '_sleep' : ''}${b}` }]; },
  built: v => { const s = S(v), g = s.mouth = new THREE.Group(); g.matrixAutoUpdate = false; v.inner.add(g); s.item = ''; bite(v); }, changed: bite,
  tick: v => { const s = S(v); s.keenO = s.keen; s.keen += ((v.act & KEEN ? 1 : 0) - s.keen) * .4; s.lowO = s.low; s.low = v.act & CROUCH ? Math.min(5, s.low + .2) : 0; if (v.act & STUCK) s.leg++; },
  moves: v => { const s = S(v); return !!(v.act & (CROUCH | SLEEPS | STUCK | POUNCE)) || s.keen > .01 || s.keenO > .01; },
  pose: (v, p) => {
    const s = S(v), { P, pt, age } = p, { head: H, body: B, tail: Q, right_hind_leg: rh, left_hind_leg: lh, right_front_leg: rf, left_front_leg: lf } = P, legs = [rh, lh, rf, lf], roll = lerp(pt, s.keenO, s.keen) * .11 * PI, low = lerp(pt, s.lowO, s.low), yaw = H.rotation.y, pitch = H.rotation.x, baby = v.baby, sleeps = v.act & SLEEPS;
    H.rotation.z = roll; for (const l of legs) l.visible = !sleeps; if (baby) play(p, 'fox_baby_walk', p.pos / 20, Math.min(1, p.spd * 2.5)); else quadruped(v, p);
    if (v.act & CROUCH) { H.rotation.x = H.userData.base[3]; H.rotation.y = H.userData.base[4]; B.rotation.x += .10471976; H.position.y += baby ? low / 2 : low; B.position.y += baby ? low / 6 : low; const w = cos(age) * .05; B.rotation.y = w; rh.rotation.z = lh.rotation.z = w; rf.rotation.z = lf.rotation.z = w / 2; }
    else if (sleeps) {
      B.rotation.z = -PI / 2; if (baby) { B.rotation.x = -PI / 18; B.position.x--; B.position.y++; B.position.z--; Q.rotation.x = -2.1816616; Q.position.x -= .7; Q.position.y += .9; Q.position.z += .6; H.position.x -= 2; H.position.y += 2.8; H.position.z -= 4; } else { B.position.y += 5; Q.rotation.x = -PI * 5 / 6; H.position.x += 2; H.position.y += 2.99; }
      H.rotation.set(0, -PI * 2 / 3, cos(age * .027) / 22);
    } else if (v.act & SITS) {
      rf.rotation.x = lf.rotation.x = -PI / 12;
      if (baby) { B.rotation.x = -.959931; B.position.z -= 2.25; B.position.y += 1.5; Q.position.y -= .6; Q.position.z -= 1; Q.rotation.x = .95993114; H.position.y -= .75; for (const l of [rf, lf]) l.position.z--; for (const l of [rh, lh]) l.position.z -= 3.75; }
      else { B.rotation.x = PI / 6; B.position.y -= 7; B.position.z += 3; Q.rotation.x = PI / 4; Q.position.z--; H.position.y -= 6.5; H.position.z += 2.75; for (const l of [rh, lh]) { l.rotation.x = -PI * 5 / 12; l.position.y += 4; l.position.z -= .25; } }
    }
    if (v.act & POUNCE && !baby) { B.position.y -= low / 2; H.position.y -= low / 2; }
    if (v.act & STUCK) { H.rotation.x = H.rotation.y = 0; const c = cos((s.leg + pt) * .67 * .4662) * .1; rh.rotation.x = lf.rotation.x = c; lh.rotation.x = rf.rotation.x = -c; }
    v.inner.matrix.copy(STAND); if (v.act & (POUNCE | STUCK)) v.inner.matrix.premultiply(new M().makeRotationX(-lerp(pt, v.pitchO, v.pitch) * D)); v.inner.matrixWorldNeedsUpdate = true;
    if (s.mouth && s.item) { // FoxHeldItemLayer
      const m = s.mouth.matrix.makeScale(16, 16, 16).multiply(T(H.position.x / 16, H.position.y / 16, H.position.z / 16)); if (baby) m.multiply(new M().makeScale(.75, .75, .75));
      m.multiply(new M().makeRotationZ(roll)).multiply(new M().makeRotationY(yaw)).multiply(new M().makeRotationX(pitch)).multiply(baby ? sleeps ? T(.4, .26, .15) : T(.06, .26, -.5) : sleeps ? T(.46, .26, .22) : T(.06, .27, -.5)).multiply(new M().makeRotationX(PI / 2)); if (sleeps) m.multiply(new M().makeRotationZ(PI / 2)); s.mouth.matrixWorldNeedsUpdate = true;
    }
  },
};
