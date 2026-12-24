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
/** место предмета в правой руке (ItemInHandLayer, translateToHand; у скелета рука тоньше — на пиксель вбок) */
export function palm(v: View, side = 0, arm = 'right_arm') {
  const g = new THREE.Group(), at = new THREE.Group(); g.position.x = side; g.rotation.set(-PI / 2, PI, 0, 'XYZ'); if (v.baby) at.position.set(0, 1, -4.5); /* рука короче */ else at.position.set(arm === 'left_arm' ? -1 : 1, 2, -10); at.scale.setScalar(16); g.add(at); v.parts[arm].add(g); return at;
}
/** меч в руке */
export const sword = (item: string, side = 0) => (v: View) => { const at = palm(v, side); held(item, 'thirdperson_righthand').o.then(o => { at.add(o.clone()); wake(); }).catch(mc.noteErr); };
function arm(v: View) { const s = S(v); s.hand = palm(v, 1); s.key = ''; bow(v); }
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
/** WitherSkeletonRenderer: каменный меч, обе руки вперёд (SkeletonModel без лука) */
export const wither_skeleton: MobLook = {
  layers: () => [{ m: 'wither_skeleton', t: 'skeleton/wither_skeleton' }], built: sword('stone_sword', 1), moves: () => true,
  pose: (v, p) => {
    humanoid(p); const { right_arm: r, left_arm: l } = p.P, s = Math.sin(Math.min(1, p.sw) * PI), q = Math.sin((1 - (1 - p.sw) ** 2) * PI);
    if (v.act & 1) { const x = -PI / 2 - s * 1.2 + q * .4, y = .1 - s * .6; r.rotation.set(x, -y, 0); l.rotation.set(x, y, 0); } else r.rotation.x = r.rotation.x * .5 - PI / 10; bobArms(p);
  },
};
