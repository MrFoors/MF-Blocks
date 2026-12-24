// Пиглин и громила (AbstractPiglinModel, PiglinModel): уши качаются, оружие в руке, левой держит золото и любуется, танцует; вне Незера дрожит
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { held } from '../../player.ts';
import { wake } from '../../scene.ts';
import { lerp, state, type MobLook, type Pose, type View } from '../view.ts';
import { bobArms, chop, humanoid } from '../pose.ts';
import { palm } from './skeleton.ts';

const S = state(() => ({ right: null as THREE.Group | null, left: null as THREE.Group | null, keys: ['', ''], pull: 0 })), PULLS = 4, LOADED = 512, DANCES = 1024, ADMIRES = 2048, { PI, sin, cos } = Math;
/** ушами (AbstractPiglinModel.setupAnim) */
export function ears(v: View, { P, age, pos, spd }: Pose) { const d = (v.baby ? 5 : 30) * PI / 180, f = age * .1 + pos * .5, a = .08 + spd * .4; P.left_ear.rotation.z = -d - cos(f * 1.2) * a; P.right_ear.rotation.z = d + cos(f) * a; }
/** предметы в руках: в правой — оружие (арбалет меняет вид, пока заряжает), в левой — золото */
function hands(v: View) {
  const s = S(v), [carry, off] = v.type === 'piglin_brute' ? ['golden_axe', ''] : v.coat.split(':'), q = s.pull / 25;
  const model = carry !== 'crossbow' ? carry : v.act & PULLS ? 'crossbow_pulling_' + (q >= 1 ? 2 : q >= .58 ? 1 : 0) : v.act & LOADED ? 'crossbow_arrow' : carry;
  const put = (i: 0 | 1, item: string, m: string) => { const at = i ? s.left : s.right; if (!at || s.keys[i] === m) return; s.keys[i] = m; at.clear(); wake(); if (item) held(item, i ? 'thirdperson_lefthand' : 'thirdperson_righthand', m === item ? undefined : m).o.then(o => { if (s.keys[i] === m && (i ? s.left : s.right) === at) { at.clear(); at.add(o.clone()); wake(); } }).catch(mc.noteErr); };
  put(0, carry, model); put(1, off, off);
}
export const piglin: MobLook = {
  layers: v => { const n = v.type + (v.baby ? '_baby' : ''); return [{ m: n, t: 'piglin/' + n }]; }, shakes: true, moves: () => true,
  built: v => { const s = S(v); s.right = palm(v); s.left = palm(v, 0, 'left_arm'); s.keys = ['', '']; hands(v); }, changed: (v, was) => { if (!(was.act & PULLS)) S(v).pull = 0; hands(v); }, tick: v => { if (v.act & PULLS) { S(v).pull++; hands(v); } },
  pose: (v, p) => {
    humanoid(p); ears(v, p); const { head: h, right_arm: r, left_arm: l, body: B } = p.P, [carry, off] = v.type === 'piglin_brute' ? ['golden_axe', ''] : v.coat.split(':'), melee = !!(v.act & 1) && carry !== 'crossbow';
    if (carry) r.rotation.x = r.rotation.x * .5 - PI / 10; if (off) l.rotation.x = l.rotation.x * .5 - PI / 10;
    if (v.act & DANCES) {
      bobArms(p); const d = p.age / 60; p.P.right_ear.rotation.z = PI / 6 + PI / 180 * sin(d * 30) * 10; p.P.left_ear.rotation.z = -PI / 6 - PI / 180 * cos(d * 30) * 10; h.position.x += sin(d * 10); h.position.y += sin(d * 40) + .4;
      r.rotation.z = PI / 180 * (70 + cos(d * 40) * 10); l.rotation.z = -r.rotation.z; r.position.y += sin(d * 40) * .5 - .5; l.position.y += sin(d * 40) * .5 + .5; B.position.y += sin(d * 40) * .35;
    } else if (v.act & ADMIRES) { bobArms(p); h.rotation.x = .5; h.rotation.y = 0; l.rotation.y = .5; l.rotation.x = -.9; }
    else if (melee && p.sw > 0) { chop(p); bobArms(p); } else { bobArms(p);
      if (melee) r.rotation.x = -1.8;
      else if (v.act & PULLS) { const k = Math.min(1, (S(v).pull + p.pt) / 25); r.rotation.y = -.8; r.rotation.x = -.97079635; l.rotation.y = lerp(k, .4, .85); l.rotation.x = lerp(k, -.97079635, -PI / 2); }
      else if (v.act & LOADED) { r.rotation.y = -.3 + h.rotation.y; l.rotation.y = .6 + h.rotation.y; r.rotation.x = -PI / 2 + h.rotation.x + .1; l.rotation.x = -1.5 + h.rotation.x; } }
  },
};
export const piglin_brute: MobLook = piglin;
