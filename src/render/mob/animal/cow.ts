import type { MobLook } from '../view.ts';
import { quadruped } from '../pose.ts';

export const cow: MobLook = { layers: v => [v.baby ? { m: 'cow_baby', t: 'cow/cow_temperate_baby' } : { m: 'cow', t: 'cow/cow_temperate' }], pose: quadruped };
