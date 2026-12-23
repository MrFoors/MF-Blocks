// Кошка (AdultFelineModel, BabyFelineModel, CatRenderer): крадётся, бежит, сидит, лежит на боку
import * as THREE from 'three';
import { STAND, lerp, state, type MobLook, type Pose, type View } from '../view.ts';
import { collar, petCoat } from './pet.ts';

const S = state(() => ({ /** ложится: тело и хвост (0…1) */ lie: 0, lieO: 0, tail: 0, tailO: 0 }));
const SITS = 32, LIES = 512, SNEAKS = 1024, RUNS = 2048, { PI, cos } = Math;

function sitting(v: View, { P }: Pose) {
  const { head: H, body: B, tail1: T, tail2: U, left_hind_leg: lh, right_hind_leg: rh, left_front_leg: lf, right_front_leg: rf } = P;
  if (v.baby) { B.rotation.x -= .43633232; B.position.y++; H.position.z += .75; T.rotation.x += .5454154; T.position.y += 4; T.position.z -= .9; lh.position.z -= .9; rh.position.z -= .9; return; }
  B.rotation.x = PI / 4; B.position.y -= 4; B.position.z += 5; H.position.y -= 3.3; H.position.z++; T.position.y += 8; T.position.z -= 2; U.position.y += 2; U.position.z -= .8; T.rotation.x = 1.7278761; U.rotation.x = 2.670354;
  for (const l of [lf, rf]) { l.rotation.x = -PI / 20; l.position.y += 2; l.position.z -= 2; } for (const l of [lh, rh]) { l.rotation.x = -PI / 2; l.position.y += 3; l.position.z -= 4; }
}
function lying(v: View, { P }: Pose, lie: number, tail: number) {
  const { head: H, body: B, tail1: T, tail2: U, left_hind_leg: lh, right_hind_leg: rh, left_front_leg: lf, right_front_leg: rf } = P;
  if (v.baby) {
    B.position.x++; H.rotation.x = lerp(lie, H.rotation.x, PI / 18); H.rotation.z = lerp(lie, H.rotation.z, -PI * 5 / 12); H.position.x++; H.position.y += .75; H.position.z -= .5;
    rf.rotation.x = -PI / 4; rf.position.x += 3.5; rf.position.y -= .5; lf.rotation.x = -PI / 2; lf.position.x++; lf.position.y--; lf.position.z -= 2;
    rh.rotation.set(PI * 2 / 9, PI / 9, -PI / 9); rh.position.x += 2.5; rh.position.y -= .25; rh.position.z += .5; lh.position.x++; lh.position.z--;
    T.rotation.x += lerp(tail, T.rotation.x, -PI / 6); T.rotation.z += lerp(tail, T.rotation.z, -PI / 18); T.position.x++; T.position.y += .5; T.position.z -= .25; return;
  }
  H.rotation.z = lerp(lie, H.rotation.z, -1.2707963); H.rotation.y = lerp(lie, H.rotation.y, 1.2707963); lf.rotation.x = -1.2707963; rf.rotation.x = -.47079635; rf.rotation.z = -.2; rf.position.x++;
  lh.rotation.x = -.4; rh.rotation.x = .5; rh.rotation.z = -.5; rh.position.x += .8; rh.position.y += 2; T.rotation.x = lerp(tail, T.rotation.x, .8); U.rotation.x = lerp(tail, U.rotation.x, -.4);
}
export const cat: MobLook = {
  layers: v => { const { skin, collar } = petCoat(v), b = v.baby ? '_baby' : '', m = 'cat' + b; return [{ m, t: `cat/cat${skin}${b}` }, ...(collar ? [{ m: m + '_collar', t: `cat/cat_collar${b}`, dye: 'collar' as const }] : [])]; },
  dress: collar,
  tick: v => { // Cat.updateLieDownAmount
    const s = S(v), on = v.act & LIES; s.lieO = s.lie; s.tailO = s.tail; s.lie = on ? Math.min(1, s.lie + .15) : Math.max(0, s.lie - .22); s.tail = on ? Math.min(1, s.tail + .08) : Math.max(0, s.tail - .13);
  },
  moves: v => { const s = S(v); return s.lie !== s.lieO || s.tail !== s.tailO; },
  pose: (v, p) => {
    const { P, pt, a, pos, spd } = p, s = S(v), k = v.baby ? .5 : 1, { head: H, body: B, tail1: T, tail2: U } = P, low = v.act & SNEAKS, runs = v.act & RUNS, leg = (n: number) => cos(a + n) * spd;
    if (low) { B.position.y += k; H.position.y += 2 * k; T.position.y += k; U.position.y -= 4 * k; } else if (runs) U.position.y = T.position.y;
    if (low || runs) { U.position.z += 2 * k; T.rotation.x = U.rotation.x = PI / 2; }
    if (v.act & SITS) sitting(v, p); else {
      P.left_hind_leg.rotation.x = leg(0); P.right_hind_leg.rotation.x = leg(runs ? .3 : PI); P.left_front_leg.rotation.x = leg(runs ? PI + .3 : PI); P.right_front_leg.rotation.x = leg(runs ? PI : 0);
      U.rotation.x = 1.7278761 + (runs ? PI / 10 : low ? .47123894 : PI / 4) * cos(pos) * spd;
    }
    const lie = lerp(pt, s.lieO, s.lie); if (lie > 0) lying(v, p, lie, lerp(pt, s.tailO, s.tail));
    v.inner.matrix.makeTranslation(.4 * lie, .15 * lie, .1 * lie).multiply(new THREE.Matrix4().makeRotationZ(lie * PI / 2)).multiply(STAND); v.inner.matrixWorldNeedsUpdate = true; // CatRenderer.setupRotations
  },
};
