// Злость (NeutralMob): волк, эндермен. Злится, пока есть цель, и ещё 20–39 секунд после
import { state, type Brain } from './brain.ts';

const S = state(() => ({ /** на кого и до какого тика мира */ at: null as number | null, to: -1 }));
/** isAngry */
export const isAngry = (b: Brain) => S(b).to > b.env.time();
/** на игрока ли (isAngryAt) */
export const atPlayer = (b: Brain) => S(b).at === -1;
/** stopBeingAngry */
export const calm = (b: Brain) => { const s = S(b); b.hurtBy = null; b.foe = null; s.at = null; s.to = -1; };
/** updatePersistentAnger; stay — пока есть цель, злость не кончается (пчела — кончается) */
export function updateAnger(b: Brain, stay = true) {
  const s = S(b), was = s.at;
  if (b.foe !== null && b.foe >= 0 && !b.enemy() && was === b.foe) return calm(b);
  const t = b.enemy(), fresh = s.at !== b.foe; if (t) { s.at = b.foe; if (fresh || stay) s.to = b.env.time() + 400 + b.rnd.int(381); }
  if (was !== null && !isAngry(b) && !(stay && t && b.foe === -1)) calm(b); if (was === -1 && b.env.safe()) calm(b);
}
