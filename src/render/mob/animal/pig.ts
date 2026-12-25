import { horseCoat } from './horse.ts';
import type { MobLook } from '../view.ts';
import { quadruped } from '../pose.ts';

const SADDLE = { m: 'pig_saddle', t: 'equipment/pig_saddle/saddle', lift: 1 };
/** холодная — мохнатая; тёплая отличается только цветом */
export const pig: MobLook = { ahead: [SADDLE], layers: v => { const { skin, saddle } = horseCoat(v), k = skin || 'temperate'; return [v.baby ? { m: 'pig_baby', t: `pig/pig_${k}_baby` } : { m: k === 'cold' ? 'pig_cold' : 'pig', t: 'pig/pig_' + k }, ...(saddle && !v.baby ? [SADDLE] : [])]; }, pose: quadruped };
