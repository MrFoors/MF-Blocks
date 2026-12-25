import type { MobLook } from '../view.ts';
import { quadruped } from '../pose.ts';

/** тёплая и холодная — со своими рогами и шерстью; телёнок у всех один */
export const cow: MobLook = { layers: v => { const k = v.coat || 'temperate'; return [v.baby ? { m: 'cow_baby', t: `cow/cow_${k}_baby` } : { m: k === 'temperate' ? 'cow' : 'cow_' + k, t: 'cow/cow_' + k }]; }, pose: quadruped };
