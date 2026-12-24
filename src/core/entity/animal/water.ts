// Общее у водных (WaterAnimal, AgeableWaterCreature): на суше задыхаются
import type { Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { state, type Brain } from '../ai/brain.ts';

const S = state(() => ({ air: 300 }));
/** handleAirSupply: воздуха на 15 секунд, потом 2 урона в секунду */
export function gasp(w: Mobs, e: Mob, b: Brain) { const s = S(b); if (e.water > 0 || e.hp <= 0) s.air = 300; else if (--s.air <= -20) { s.air = 0; w.hurt(e, 2, { fall: true }); } }
