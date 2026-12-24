// Броненосец (ArmadilloModel): ходит, сворачивается, лежит клубком и выглядывает, разворачивается — по кадрам из игры
import * as THREE from 'three';
import { state, type MobLook } from '../view.ts';
import { play } from '../anim.ts';

const ROLL = 64, SCARED = 128, UNROLL = 256, PEEK = 512, HIDDEN = 1024, D = Math.PI / 180, S = state(() => ({ /** что делает, с какого возраста, сколько раз выглянул */ does: 0, since: 0, peek: 0 })), lim = THREE.MathUtils.clamp;
export const armadillo: MobLook = {
  layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'armadillo' + b, t: 'armadillo/armadillo' + b }]; }, moves: v => !!(v.act & (ROLL | SCARED | UNROLL)),
  tick: v => { const s = S(v), does = v.act & (ROLL | SCARED | UNROLL), peek = v.act & PEEK; if (does !== s.does) { s.does = does; s.since = v.age - (does === SCARED ? 50 : 0); } else if (peek !== s.peek) s.since = v.age; s.peek = peek; },
  pose: (v, p) => {
    const { P, age } = p, s = S(v), hid = !!(v.act & HIDDEN), H = P.head, b = v.baby ? 'baby_' : ''; for (const m of P.body.children) if ((m as THREE.Mesh).isMesh) m.visible = !hid; P.left_hind_leg.visible = P.right_hind_leg.visible = P.tail.visible = !hid; P.cube.visible = hid;
    if (hid) H.rotation.set(H.userData.base[3], H.userData.base[4], H.userData.base[5]); else { H.rotation.x = lim(H.rotation.x, -22.5 * D, 25 * D); H.rotation.y = lim(H.rotation.y, -32.5 * D, 32.5 * D); play(p, `armadillo_${b}walk`, p.pos * .825, Math.min(1, p.spd * 2.5)); }
    if (s.does) play(p, `armadillo_${b}${s.does === ROLL ? 'roll_up' : s.does === SCARED ? 'peek' : 'roll_out'}`, Math.max(0, age - s.since) / 20);
  },
};
