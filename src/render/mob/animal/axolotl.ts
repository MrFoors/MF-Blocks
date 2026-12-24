// Аксолотль (AdultAxolotlModel, BabyAxolotlModel): плывёт, висит в воде, ползёт, лежит, притворяется мёртвым — взрослый плавно переходит из одного в другое, детёныш — по кадрам
import { lerp, state, type MobLook, type Parts, type View } from '../view.ts';
import { play } from '../anim.ts';

const LIMP = 128, WET = 256, { PI, sin, cos, min, max } = Math, D = PI / 180, S = state(() => ({ /** BinaryAnimator: притворился, в воде, на земле, двигается — 0…10 тиков, сейчас и тик назад */ f: [0, 0, 0, 0], o: [0, 0, 0, 0], /** детёныш: что делает и с какого возраста */ does: '', since: 0 }));
const ease = (x: number) => -(cos(PI * x) - 1) / 2;
/** setupAnim взрослого; левые ноги зеркалятся на правые */
function grown(P: Parts, age: number, pitch: number, turn: number, [dead, water, ground, go]: number[]) {
  const { body: B, head: H, tail: Q, top_gills: G, left_gills: gl, right_gills: gr, left_hind_leg: lh, right_hind_leg: rh, left_front_leg: lf, right_front_leg: rf } = P, idle = 1 - go;
  const legs = (l: typeof lh, x: number, y: number, z: number, k: number) => { l.rotation.x += x * k; l.rotation.y += y * k; l.rotation.z += z * k; }, gills = (x: number, y: number) => { G.rotation.x += x; gl.rotation.y += y; gr.rotation.y -= y; };
  B.rotation.y += turn * D; let k = min(go, water);
  if (k > 1e-5) { const t = age * .33, s = sin(t), c = cos(t), w = .13 * s; B.rotation.x += (pitch * D + w) * k; H.rotation.x -= w * 1.8 * k; B.position.y -= .45 * c * k; gills((-.5 * s - .8) * k, (.3 * s + .9) * k); Q.rotation.y += .3 * cos(t * .9) * k; legs(lh, 1.8849558, -.4 * s, PI / 2, k); legs(lf, 1.8849558, -.2 * c - .1, PI / 2, k); }
  k = min(idle, water);
  if (k > 1e-5) { const t = age * .075, c = cos(t), x = (-.15 + .075 * c) * k; B.rotation.x += x; B.position.y -= sin(t) * .15 * k; H.rotation.x -= x; gills(.2 * c * k, (-.3 * c - .19) * k); legs(lh, PI * .75 - c * .11, .47123894, 1.7278761, k); legs(lf, PI / 4 - c * .2, 2.042035, 0, k); Q.rotation.y += .5 * c * k; }
  k = min(go, ground);
  if (k > 1e-5) { const t = age * .11, c = cos(t), h = (c * c - 2 * c) / 5, f = .7 * c, w = .09 * c * k, g = (.6 - .08 * (c * c + 2 * sin(t))) * k; H.rotation.y += w; Q.rotation.y += w; gills(g, -g); legs(lh, .9424779, 1.5 - h, -.1, k); legs(lf, 1.0995574, PI / 2 - f, 0, k); legs(rh, .9424779, -1 - h, 0, k); legs(rf, 1.0995574, -PI / 2 - f, 0, k); }
  k = min(idle, ground);
  if (k > 1e-5) { const t = age * .09, s = sin(t), c = cos(t), m = s * s - 2 * s, g = (.6 + .05 * (c * c - 3 * s)) * k; H.rotation.x += -.09 * m * k; H.rotation.z += -.2 * k; Q.rotation.y += (-.1 + .1 * m) * k; gills(g, -g); legs(lh, 1.1, 1, 0, k); legs(lf, .8, 2.3, -.5, k); }
  if (dead > 1e-5) { legs(lh, 1.4137167, 1.0995574, PI / 4, dead); legs(lf, PI / 4, 2.042035, 0, dead); B.rotation.x += -.15 * dead; B.rotation.z += .35 * dead; }
  k = 1 - min(ground, go); if (k > 1e-5) for (const [r, l] of [[rh, lh], [rf, lf]]) legs(r, l.rotation.x, -l.rotation.y, -l.rotation.z, k);
}
const moving = (v: View) => v.spd > 1e-5 || v.pitch !== v.pitchO || v.yaw !== v.yawO;
export const axolotl: MobLook = {
  layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'axolotl' + b, t: `axolotl/axolotl_${v.coat || 'lucy'}${b}` }]; }, moves: () => true,
  tick: v => {
    const s = S(v), dead = !!(v.act & LIMP), wet = !!(v.act & WET), go = moving(v), on = [dead, !dead && wet, !dead && !wet && v.ground, go]; s.o = s.f; s.f = s.f.map((n, i) => on[i] ? min(10, n + 1) : max(0, n - 1));
    const does = dead ? 'limp' : go ? wet && !v.ground ? 'swim' : !wet && v.ground ? 'walk' : 'wade' : wet ? v.ground ? 'rest_wet' : 'float' : 'rest'; if (does !== s.does) { s.does = does; s.since = v.age; }
  },
  pose: (v, p) => {
    const s = S(v), { P, pt, age } = p, H = P.head, turn = H.rotation.y / D; H.rotation.set(H.userData.base[3], H.userData.base[4], H.userData.base[5]);
    if (!v.baby) return grown(P, age, lerp(pt, v.pitchO, v.pitch), turn, s.f.map((n, i) => ease(lerp(pt, s.o[i], n) / 10)));
    const sec = max(0, age - s.since) / 20; if (s.does === 'walk') { play(p, 'axolotl_walk', p.pos * .75, min(1, p.spd * 30)); play(p, 'axolotl_walk_wet', sec); } else if (s.does && s.does !== 'wade') play(p, 'axolotl_' + s.does, sec); // по дну (wade) — без движений, как в игре
  },
};
