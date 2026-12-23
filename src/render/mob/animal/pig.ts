import type { MobLook } from '../view.ts';
import { quadruped } from '../pose.ts';

export const pig: MobLook = { layers: v => [v.baby ? { m: 'pig_baby', t: 'pig/pig_temperate_baby' } : { m: 'pig', t: 'pig/pig_temperate' }], pose: quadruped };
