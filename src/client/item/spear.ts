// Копьё (KineticWeapon): держишь наперевес — урон по скорости сближения, ударил — укол; кого задело, считает ядро
import { charmsOf, lunge } from '../../core/player/charms.ts';
import { SPEARS } from '../../core/player/weapons.ts';
import { coreHooks, sendStab } from '../../editor/edit.ts';
import { pinv, wear } from '../inv.ts';
import { sound } from '../sound.ts';
import { st } from '../state.ts';
import { aimed, held, me, moved, since, type Item } from './item.ts';

let from = 0, name = '', hitAt = 0; // когда взял наперевес, какое, когда кого-то задело
const say = (what: string) => sound(`item.spear${held() === 'wooden_spear' ? '_wood' : ''}.${what}`);
/** ticks — с нажатия; укол — −1 с уроном */
const stab = (ticks: number, dmg?: number) => { const w = me.w!; sendStab({ item: held(), ...aimed(w), move: moved(w), ticks, dmg, creative: !w.life, charms: charmsOf(pinv.items[st.slot]) }); };
coreHooks.stabbed = () => { if (performance.now() - hitAt > 500) hitAt = performance.now(); say('hit'); }; // onKineticHit: отдача 10 тиков
export const spear: Item = {
  aims: true, touch: true, use: () => { },
  hold: () => { from = performance.now(); name = held(); hitAt = 0; say('use'); return true; }, release: () => { from = 0; }, cancel: () => { from = 0; },
  using: () => from && name === held() ? { kind: 'spear', t: since(from), hit: since(hitAt) } : null,
  tick: u => { if (u?.kind !== 'spear') return; const s = SPEARS[held()]; if (u.t >= s.delay && u.t <= s.delay + s.hurt[0]) stab(Math.floor(u.t)); },
  thrust: dmg => {
    say('attack'); stab(-1, dmg); const w = me.w!, l = charmsOf(pinv.items[st.slot]).lunge; if (!l || me.riding() || w.gliding || w.inWater || w.life && w.life.food <= 6) return; // Выпад: не верхом, не в воде, не голодным
    const [x, z] = lunge(l, w.yaw, w.pitch); w.vx += x; w.vz += z; w.life?.addExh(4 * l); wear(); sound('item.spear.lunge_' + Math.min(3, l));
  },
};
