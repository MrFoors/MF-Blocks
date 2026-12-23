// Злость (NeutralMob): волк, эндермен. Злится, пока есть цель, и ещё 20–39 секунд после
import { state, type Brain } from './brain.ts';

const S = state(() => ({ /** на кого и до какого тика мира */ at: null as number | null, to: -1 }));
/** isAngry */
export const isAngry = (b: Brain) => S(b).to > b.env.time();
/** на игрока ли (isAngryAt) */
export const atPlayer = (b: Brain) => S(b).at === -1;
/** updatePersistentAnger */
export function updateAnger(b: Brain) {
  const s = S(b), was = s.at, calm = () => { b.hurtBy = null; b.foe = null; s.at = null; s.to = -1; };
  if (b.foe !== null && b.foe >= 0 && !b.enemy() && was === b.foe) return calm();
  const t = b.enemy(); if (t) { s.at = b.foe; s.to = b.env.time() + 400 + b.rnd.int(381); }
  if (was !== null && !isAngry(b) && !(t && b.foe === -1)) calm(); if (was === -1 && b.env.safe()) calm();
}
