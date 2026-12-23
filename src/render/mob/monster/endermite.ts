import { portalSparks, type MobLook } from '../view.ts';
import { wriggle } from '../pose.ts';

export const endermite: MobLook = { layers: () => [{ m: 'endermite', t: 'endermite/endermite' }], onBack: true, moves: () => true, tick: v => portalSparks(v, .4, .3), pose: (_v, p) => wriggle(p, 4, .01, .1) };
