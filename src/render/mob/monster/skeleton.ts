// Скелет, зимогор, болотник, иссушённый: лук в правой руке, целится (BOW_AND_ARROW)
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { held } from '../../player.ts';
import { wake } from '../../scene.ts';
import { state, type Layer, type MobLook, type Pose, type View } from '../view.ts';
import { bobArms, humanoid } from '../pose.ts';

const S = state(() => ({ /** где лук, какая модель стоит, сколько тиков натягивает */ hand: null as THREE.Group | null, key: '', pull: 0 }));
const PULLS = 4, { PI } = Math;
/** лук: пока натягивает — своя модель на каждой стадии */
function bow(v: View) {
  const s = S(v), at = s.hand; if (!at) return; const k = v.act & PULLS ? 'bow_pulling_' + (s.pull * .05 >= .9 ? 2 : s.pull * .05 >= .65 ? 1 : 0) : 'bow'; if (k === s.key) return; s.key = k;
  held('bow', 'thirdperson_righthand', k === 'bow' ? undefined : k).o.then(o => { if (s.key === k && s.hand === at) { at.clear(); at.add(o.clone()); wake(); } }).catch(mc.noteErr);
}
/** ItemInHandLayer, SkeletonModel.translateToHand */
function arm(v: View) {
  const g = new THREE.Group(), s = S(v), at = s.hand = new THREE.Group(); g.position.x = 1; g.rotation.set(-PI / 2, PI, 0, 'XYZ'); at.position.set(1, 2, -10); at.scale.setScalar(16); g.add(at); v.parts.right_arm.add(g); s.key = ''; bow(v);
}
function pose(v: View, p: Pose) {
  humanoid(p); const { head, right_arm: r, left_arm: l } = p.P;
  if (v.act & 1) { r.rotation.y = -.1 + head.rotation.y; l.rotation.y = .5 + head.rotation.y; r.rotation.x = l.rotation.x = -PI / 2 + head.rotation.x; } else r.rotation.x = r.rotation.x * .5 - PI / 10; // ITEM
  bobArms(p);
}
const look = (...layers: Layer[]): MobLook => ({
  layers: () => layers, built: arm, pose, moves: () => true,
  changed: (v, was) => { if (!(was.act & PULLS)) S(v).pull = 0; bow(v); }, tick: v => { if (v.act & PULLS) { S(v).pull++; bow(v); } },
});
export const skeleton = look({ m: 'skeleton', t: 'skeleton/skeleton' });
export const stray = look({ m: 'stray', t: 'skeleton/stray' }, { m: 'stray_outer', t: 'skeleton/stray_overlay' });
export const parched = look({ m: 'parched', t: 'skeleton/parched' });
export const bogged: MobLook = {
  ...look({ m: 'bogged', t: 'skeleton/bogged' }, { m: 'bogged_outer', t: 'skeleton/bogged_overlay' }),
  dress: v => { if (v.parts.mushrooms) v.parts.mushrooms.visible = v.coat !== '-'; }, // постригли — без грибов
};
