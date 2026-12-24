// Черепаха (TurtleModel): по земле загребает ластами, в воде гребёт; с яйцами — выше и с пузом
import { sparks, state, type MobLook } from '../view.ts';
import { quadruped } from '../pose.ts';

const { cos } = Math, S = state(() => ({ wet: false }));
export const turtle: MobLook = {
  layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'turtle' + b, t: 'turtle/turtle' + b }]; }, tick: v => { S(v).wet = !!sparks.wet?.(v.to.x + .5, v.to.y + .7, v.to.z + .5); },
  pose: (v, p) => {
    quadruped(v, p); const { P, pos, spd } = p, { right_front_leg: rf, left_front_leg: lf, right_hind_leg: rh, left_hind_leg: lh, egg_belly: egg } = P, dig = v.act & 64 ? 1 : 0;
    if (v.ground && !S(v).wet) { const w = pos * 5, f = cos((dig ? 4 : 1) * w) * 8 * spd * (dig ? 2 : 1), h = cos(w) * 3 * spd; rf.rotation.y = -f; lf.rotation.y = f; rh.rotation.y = -h; lh.rotation.y = h; }
    else { const w = cos(pos * .6662 * .6) * .5 * spd; rh.rotation.x = w; lh.rotation.x = -w; rf.rotation.z = -w; lf.rotation.z = w; }
    if (egg) { egg.visible = v.coat === 'egg'; if (egg.visible) P.root.position.y--; }
  },
};
