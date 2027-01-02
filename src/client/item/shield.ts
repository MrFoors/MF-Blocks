// Щит (ShieldItem, BlocksAttacks): держишь ПКМ — закрыт; в левой руке — если правой нажимать нечего
import { OFFHAND } from '../../core/player/inventory.ts';
import { shieldWear } from '../../core/player/weapons.ts';
import { usedNow, wear } from '../inv.ts';
import { sound } from '../sound.ts';
import { st } from '../state.ts';
import { held, offHeld, since, type Item } from './item.ts';

let from = 0, left = false, broken = 0;
const up = () => !!from && /^shield\b/.test((left ? offHeld() : held()) ?? '');
export const shield: Item = {
  aims: true, off: true, hold: off => { if (performance.now() < broken) return false; from = performance.now(); left = off; return true; }, release: () => { from = 0; },
  using: () => up() ? { kind: 'shield', t: since(from), off: left } : null,
};
/** ударили топором — щит не поднять 5 секунд */
export function disarm() { from = 0; broken = performance.now() + 5000; sound('item.shield.break', .8, .8 + Math.random() * .4); }
/** принял удар: изнашивается; сломался — рука свободна */
export function blocked(dmg: number) { sound('item.shield.block', 1, .8 + Math.random() * .4); usedNow(left ? OFFHAND : st.slot); wear(shieldWear(dmg), left ? OFFHAND : st.slot); if (!up()) from = 0; }
