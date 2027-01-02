// Трезубец (TridentItem): замахнулся на 10 тиков и отпустил — бросок
import { damageOf, maxDamage } from '../../core/player/gear.ts';
import { charmsOf, surge } from '../../core/player/charms.ts';
import { sendSpin, sendThrow } from '../../editor/edit.ts';
import { own, pinv, spend, usedNow, wear } from '../inv.ts';
import { sound } from '../sound.ts';
import { st } from '../state.ts';
import { aimed, held, me, moved, since, type Item } from './item.ts';

let from = 0; /** в воде или под дождём и не едет — иначе «Тягун» не тянет */ const wet = () => !!me.w && (me.w.inWater || me.w.rained) && !me.riding();
export const trident: Item = {
  aims: true, touch: true, use: () => { },
  hold: () => { const it = pinv.items[st.slot]; if (!(own.survival && it && damageOf(it) >= maxDamage(it) - 1) && (!surge(charmsOf(it).riptide) || wet())) from = performance.now(); return true; }, cancel: () => { from = 0; }, // nextDamageWillBreak — не бросается
  release: () => {
    const t = from ? since(from) : 0, w = me.w; from = 0; if (!w || held() !== 'trident' || t < 10) return;
    const l = charmsOf(pinv.items[st.slot]).riptide; if (l) { if (!wet()) return; usedNow(); wear(); const c = charmsOf(pinv.items[st.slot]); w.surge(surge(l)); sendSpin(20, 1, c); sound('item.trident.riptide_' + Math.min(3, l)); return; } // Тягун: летит сам игрок
    wear(); const it = pinv.items[st.slot]; sound('item.trident.throw'); sendThrow({ what: 'trident', ...aimed(w), move: moved(w), onGround: w.onGround, item: it ? { ...it, count: 1 } : undefined }); spend();
  },
  using: () => from && held() === 'trident' ? { kind: 'trident', t: since(from) } : null,
};
