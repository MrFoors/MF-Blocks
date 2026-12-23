import type { MobLook } from '../view.ts';
import { wriggle } from '../pose.ts';

export const silverfish: MobLook = {
  layers: () => [{ m: 'silverfish', t: 'silverfish/silverfish' }], onBack: true, moves: () => true,
  pose: (_v, p) => { // SilverfishModel: чешуя едет вместе с телом
    const { P } = p; wriggle(p, 7, .05, .2); P.layer0.rotation.y = P.segment2.rotation.y;
    for (const [l, k] of [['layer1', 'segment4'], ['layer2', 'segment1']]) { P[l].rotation.y = P[k].rotation.y; P[l].position.x = P[k].position.x; }
  },
};
