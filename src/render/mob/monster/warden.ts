// Хранитель (WardenModel, WardenRenderer): поверх тела — светящиеся слои: пятна, два мерцающих узора, усики (вспыхивают, когда услышал) и сердце (бьётся тем чаще, чем злее)
import * as THREE from 'three';
import { lerp, sparks, state, type MobLook, type Pose, type View } from '../view.ts';
import { play } from '../anim.ts';

const { sin, cos, PI, min, max } = Math, EMERGES = 512, DIGS = 1024, ROARS = 2048, SNIFFS = 4096, POSES = 7680, ANIM: Record<number, string> = { [EMERGES]: 'warden_emerge', [DIGS]: 'warden_dig', [ROARS]: 'warden_roar', [SNIFFS]: 'warden_sniff' }, OFF = -1e9;
const S = state(() => ({ /** когда началось (возраст): поза, удар, выстрел */ since: {} as Record<number, number>, hit: OFF, boom: OFF, hits: -1, /** вспышка усиков и удар сердца: 10…0 */ ear: 0, earO: 0, heart: 0, heartO: 0, lit: [] as THREE.Material[][] }));
const LAYERS = [{ m: 'warden', t: 'warden/warden' }, ...[['glow', 'warden_bioluminescent_layer'], ['spots', 'warden_pulsating_spots_1'], ['spots', 'warden_pulsating_spots_2'], ['tendrils', 'warden'], ['heart', 'warden_heart']].map(([m, t], i) => ({ m: 'warden_' + m, t: 'warden/' + t, glow: true, dye: 'pulse' as const, over: i + 1 }))];

/** у каждого хранителя свои светящиеся материалы: яркость у всех разная. Слои — по порядку LAYERS */
function built(v: View) {
  const s = S(v), skins = [...new Set(v.dyed.map(d => d[1]))]; s.lit = skins.map(() => []);
  for (const [m, skin] of v.dyed) { const c = skin[0].clone(); c.blending = THREE.NormalBlending; m.material = c; s.lit[skins.indexOf(skin)].push(c); }
}
function tick(v: View) {
  const s = S(v), age = Math.floor(v.age), { x, y, z } = v.to; s.earO = s.ear; s.heartO = s.heart; if (s.ear) s.ear--; if (s.heart) s.heart--;
  if (s.hits !== v.hits) { if (s.hits >= 0) { s.hit = v.age; delete s.since[ROARS]; } s.hits = v.hits; }
  if (v.dead) return; const angry = +v.coat.split(':')[0]; if (age % (40 - Math.floor(min(1, max(0, angry / 80)) * 30)) === 0) { s.heart = 10; sparks.pound?.(x, y, z); } // getHeartBeatDelay
  const k = v.act & (EMERGES | DIGS); if (k && v.age - s.since[k] < 90) for (let i = 0; i < 30; i++) sparks.scuff?.(x + .5 + (Math.random() - .5) * 1.4, y + .5, z + .5 + (Math.random() - .5) * 1.4); // clientDiggingParticles
}
function frame(v: View, pt: number) {
  const s = S(v), age = v.age + pt, k = [1, max(0, cos(age * .045) * .25), max(0, cos(age * .045 + PI) * .25), lerp(pt, s.earO, s.ear) / 10, lerp(pt, s.heartO, s.heart) / 10];
  s.lit.forEach((l, i) => { for (const m of l) { m.opacity = k[i]; m.visible = k[i] > 1e-5; } });
}
function pose(v: View, p: Pose) {
  const { P, age, pos, spd, pt } = p, s = S(v), { head: h, body: b, left_leg: L, right_leg: R, left_arm: l, right_arm: r } = P; if (!h || !b) return;
  const k = min(.5, 3 * spd), a = pos * .8662, c = cos(a), n = sin(a), q = min(.35, k); // animateWalk
  h.rotation.z += .3 * n * k; h.rotation.x += 1.2 * cos(a + PI / 2) * q; b.rotation.z = .1 * n * k; b.rotation.x = c * q; L.rotation.x = c * k; R.rotation.x = cos(a + PI) * k; l.rotation.x = -.8 * c * k; r.rotation.x = -.8 * n * k;
  const t = age * .1; h.rotation.z += .06 * cos(t); h.rotation.x += .06 * sin(t); b.rotation.z += .025 * sin(t); b.rotation.x += .025 * cos(t); // animateIdlePose
  const e = lerp(pt, s.earO, s.ear) / 10 * cos(age * 2.25) * PI * .1; P.left_tendril.rotation.x = e; P.right_tendril.rotation.x = -e;
  const go = (name: string, from: number, len: number) => { const sec = (age - from) / 20; if (sec >= 0 && sec < len) play(p, name, sec); };
  go('warden_attack', s.hit, .33333); go('warden_boom', s.boom, 3); for (const id of [DIGS, EMERGES, ROARS, SNIFFS]) if (id in s.since) go(ANIM[id], s.since[id], id === DIGS ? 1e9 : id === EMERGES ? 6.68 : id === ROARS ? 4.2 : 4.16); // ушёл в землю — там и остаётся
}
export const warden: MobLook = {
  layers: () => LAYERS, moves: () => true, built, tick, frame, pose,
  changed: (v, was) => {
    const s = S(v), k = v.act & POSES, [, clicks, booms] = v.coat.split(':'), [, c, b] = was.coat.split(':'); if (k && k !== (was.act & POSES)) s.since[k] = v.age;
    if (clicks !== c) s.ear = 10; if (booms !== b) s.boom = v.age;
  },
};
