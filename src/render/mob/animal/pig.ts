import type { MobLook } from '../view.ts';
import { quadruped } from '../pose.ts';

/** холодная — мохнатая; тёплая отличается только цветом */
export const pig: MobLook = { layers: v => { const k = v.coat || 'temperate'; return [v.baby ? { m: 'pig_baby', t: `pig/pig_${k}_baby` } : { m: k === 'cold' ? 'pig_cold' : 'pig', t: 'pig/pig_' + k }]; }, pose: quadruped };
