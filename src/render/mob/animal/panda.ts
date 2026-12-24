// Панда (PandaModel, BabyPandaModel, PandaRenderer, PandaHoldsItemLayer): по окрасу видно характер; сидит и жуёт бамбук, лежит на спине, кувыркается, чихает, мотает головой
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { dropObj } from '../../ents.ts';
import { wake } from '../../scene.ts';
import { STAND, T, lerp, sparks, state, type MobLook, type View } from '../view.ts';
import { quadruped } from '../pose.ts';

const SITS = 32, EATS = 64, BACK = 128, ROLLS = 256, SNEEZES = 512, SULKS = 1024, { PI, sin, max, min } = Math, X = (deg: number) => new THREE.Matrix4().makeRotationX(deg * PI / 180);
const S = state(() => ({ sit: 0, sitO: 0, back: 0, backO: 0, roll: 0, rollO: 0, /** тиков кувырка, чиха, еды */ rollT: 0, sneeze: 0, eat: 0, hand: null as THREE.Group | null, item: '' }));
const near = (v: number, on: boolean) => on ? min(1, v + .15) : max(0, v - .19);
function hold(v: View) {
  const s = S(v), item = v.coat.split(':')[1] ?? '', g = s.hand; if (!g || s.item === item) return; s.item = item; g.clear(); if (!item) return;
  dropObj(item, 'ground').then(o => { if (s.hand !== g || s.item !== item) return; o.position.y -= o.userData.lift ?? 0; g.add(o); wake(); }).catch(mc.noteErr);
}
/** setupRotations: кувырок — четыре четверти оборота, на каждой свой сдвиг вверх */
function tumble(t: number, baby: boolean) {
  const n = Math.floor(t), q = Math.floor(n / 8), y = baby ? .3 : .8; if (t <= 0 || q > 3) return null;
  const at = (i: number) => 90 * q + 90 * (i - 8 * q) / 7, a = n + 1 < 8 * (q + 1) ? lerp(t - n, at(n), at(n + 1)) : at(n);
  return T(0, q === 0 ? (y + .2) * a / 90 : q === 1 ? y + .2 + (y - .2) * (a - 90) / 90 : q === 2 ? y + y * (270 - a) / 90 : y * (360 - a) / 90, 0).multiply(X(-a));
}
export const panda: MobLook = {
  layers: v => { const g = v.coat.split(':')[0], own = g && g !== 'normal' ? g : ''; return [v.baby ? { m: 'panda_baby', t: `panda/${own && own + '_'}panda_baby` } : { m: 'panda', t: `panda/panda${own && '_' + own}` }]; },
  built: v => { const s = S(v), g = s.hand = new THREE.Group(); g.matrixAutoUpdate = false; v.inner.add(g); s.item = ''; hold(v); }, changed: hold,
  tick: v => {
    const s = S(v); s.sitO = s.sit; s.backO = s.back; s.rollO = s.roll; s.sit = near(s.sit, !!(v.act & SITS)); s.back = near(s.back, !!(v.act & BACK)); s.roll = near(s.roll, !!(v.act & ROLLS));
    s.rollT = v.act & ROLLS ? s.rollT + 1 : 0; s.sneeze = v.act & SNEEZES ? s.sneeze + 1 : 0; s.eat = v.act & EATS ? s.eat + 1 : 0; if (s.eat && s.eat % 5 === 0 && s.item) sparks.munch?.(s.item, v.to.x + .5, v.to.y + 2.1, v.to.z + .5, v.yaw);
  },
  moves: v => { const s = S(v); return !!(v.act & (SITS | BACK | ROLLS | SNEEZES | SULKS)) || s.sitO + s.backO + s.rollO > 0; },
  pose: (v, p) => {
    quadruped(v, p); const s = S(v), { P, pt, age } = p, { head: H, body: B, right_front_leg: rf, left_front_leg: lf, right_hind_leg: rh, left_hind_leg: lh } = P, sit = lerp(pt, s.sitO, s.sit), back = lerp(pt, s.backO, s.back), roll = v.baby ? 0 : lerp(pt, s.rollO, s.roll), look = lerp(pt, v.pitchO, v.pitch);
    H.rotation.z = 0; for (const l of [rf, lf, rh, lh]) l.rotation.z = 0;
    if (v.act & SULKS) { H.rotation.y = H.rotation.z = .35 * sin(.6 * age); rf.rotation.x = -.75 * sin(.3 * age); lf.rotation.x = -rf.rotation.x; }
    if (s.sneeze) H.rotation.x = s.sneeze < 15 ? -PI / 4 * s.sneeze / 14 : -PI / 4;
    if (sit > 0) {
      if (v.baby) { B.rotation.x = lerp(sit, B.rotation.x, PI / 18); B.position.z = lerp(sit, B.position.z, -1.5); H.position.z = lerp(sit, H.position.z, -11.5); H.position.y = lerp(sit, H.position.y, 17.5); for (const l of [rf, lf]) l.position.z = lerp(sit, l.position.z, -5); for (const l of [rh, lh]) l.position.z = lerp(sit, l.position.z, 3); }
      else { B.rotation.x = lerp(sit, B.rotation.x, 1.7407963); H.rotation.x = lerp(sit, H.rotation.x, PI / 2); }
      rf.rotation.z = -.27079642; lf.rotation.z = .27079642; rh.rotation.z = .5707964; lh.rotation.z = -.5707964;
      if (v.act & EATS) { const c = sin(age * .6) * .2; H.rotation.x = PI / 2 + c; rf.rotation.x = lf.rotation.x = -.4 - c; }
    }
    if (back > 0) { rh.rotation.x = -.6 * sin(age * .15); lh.rotation.x = -rh.rotation.x; rf.rotation.x = .3 * sin(age * .25); lf.rotation.x = -rf.rotation.x; H.rotation.x = lerp(back, H.rotation.x, PI / 2); }
    if (roll > 0) { const c = .5 * sin(age * .5); H.rotation.x = lerp(roll, H.rotation.x, 2.0561945); rh.rotation.x = lf.rotation.x = -c; lh.rotation.x = rf.rotation.x = c; }
    const m = new THREE.Matrix4(), t = s.rollT ? tumble(s.rollT + pt, v.baby) : null; if (t) m.multiply(t);
    if (sit > 0) m.multiply(T(0, .8 * sit, 0)).multiply(X(look + 90 * sit)).multiply(T(0, -sit, 0)); if (back > 0) m.multiply(T(0, (v.baby ? .5 : 1.3) * back, 0)).multiply(X(look + 180 * back));
    v.inner.matrix.copy(m.multiply(STAND)); v.inner.matrixWorldNeedsUpdate = true;
    if (s.hand) { s.hand.visible = !!(v.act & SITS); const c = v.act & EATS ? sin(age * .6) : 0; s.hand.matrix.makeScale(16, 16, 16).multiply(T(.1, 1.4 - .09 * c, -.6 - (v.act & EATS ? .2 * c + .2 : 0))); s.hand.matrixWorldNeedsUpdate = true; }
  },
};
