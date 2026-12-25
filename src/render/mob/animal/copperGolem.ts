// Медный голем (CopperGolemModel): ходит, вертит головой, роется в сундуке – по кадрам из игры; ношу держит перед собой в обеих руках, мак – на макушке; картинка – по окислению
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { held } from '../../player.ts';
import { wake } from '../../scene.ts';
import { T, attach, state, type MobLook, type View } from '../view.ts';
import { play } from '../anim.ts';
import { crossed } from './mooshroom.ts';

const SPIN = 512, DOES = ['', 'get', 'noget', 'drop', 'nodrop'], AGE = ['', '_exposed', '_weathered', '_oxidized'], { PI, min, max } = Math, M = THREE.Matrix4;
const S = state(() => ({ /** что делает и с какого возраста */ does: 0, since: 0, spin: -1e9, was: 0, /** что нарисовано в руке */ key: '-' })), doing = (v: View) => v.act >> 6 & 7;
const part = (v: View) => { const [rust, bloom, ...it] = v.coat.split(':'); return { rust: +rust || 0, bloom: bloom === '1', it: it.join(':') }; };
/** ноша (ItemInHandLayer после translateToHand: на ходу предмет боком, у сундука – меньше) */
function load(v: View) {
  const s = S(v), arm = v.parts.right_arm, { it } = part(v), busy = doing(v) > 0, key = it && it + busy; if (!arm || s.key === key) return; s.key = key; const old = arm.getObjectByName('load'); if (old) arm.remove(old); wake(); if (!it) return; const q = JSON.parse(it);
  held(mc.fromComp(q.id.replace('minecraft:', ''), q.components ?? null), 'thirdperson_righthand').o.then((o: THREE.Object3D) => {
    if (v.parts.right_arm !== arm || s.key !== key) return; const g = new THREE.Group(); g.name = 'load'; g.add(o.clone());
    attach(arm, g, ...busy ? [new M().makeScale(.55, .55, .55), T(-.125, .3125, -.1875)] : [new M().makeRotationY(-PI / 2), T(0, 0, .125)], new M().makeRotationX(-PI / 2), new M().makeRotationY(PI), T(.0625, .125, -.625)); wake();
  }).catch(mc.noteErr);
}
/** мак на макушке (BlockDecorationLayer) */
function flower(v: View) {
  const head = v.parts.head, on = part(v).bloom, old = head?.getObjectByName('bloom'); if (!head || !!old === on) return; if (old) { head.remove(old); wake(); return; }
  (mc.texture('block/poppy') as Promise<THREE.Texture>).then(map => { if (v.parts.head !== head || !part(v).bloom || head.getObjectByName('bloom')) return; const o = new THREE.Mesh(crossed(), new THREE.MeshLambertMaterial({ map, alphaTest: .1, side: THREE.DoubleSide })); o.name = 'bloom'; attach(head, o, T(0, -1.75, 0), new M().makeScale(-1, -1, 1), T(-.5, -1, -.5)); wake(); }).catch(mc.noteErr);
}
export const copper_golem: MobLook = {
  layers: v => { const a = AGE[part(v).rust]; return [{ m: 'copper_golem', t: 'copper_golem/copper_golem' + a }, { m: 'copper_golem', t: 'copper_golem/copper_golem_eyes' + a, glow: true }]; }, moves: v => doing(v) > 0 || v.age - S(v).spin < 70,
  built: v => { S(v).key = '-'; load(v); flower(v); }, changed: v => { load(v); flower(v); },
  tick: v => { const s = S(v), d = doing(v); if (d !== s.does) { s.does = d; s.since = v.age; } if (v.act & SPIN && !(s.was & SPIN)) s.spin = v.age; s.was = v.act; },
  pose: (v, p) => {
    const s = S(v), full = !!part(v).it, { right_arm: { rotation: R }, left_arm: { rotation: L } } = p.P; play(p, full ? 'copper_golem_walk_item' : 'copper_golem_walk', p.pos * .1, min(1, p.spd * 2.5));
    if (full) { R.x = min(R.x, -.87266463); L.x = min(L.x, -.87266463); R.y = min(R.y, -.1134464); L.y = max(L.y, .1134464); R.z = min(R.z, -.064577185); L.z = max(L.z, .064577185); }
    if (s.does) play(p, 'copper_golem_' + DOES[s.does], max(0, p.age - s.since) / 20); else if (p.age - s.spin < 70) play(p, 'copper_golem_idle', max(0, p.age - s.spin) / 20);
  },
};
