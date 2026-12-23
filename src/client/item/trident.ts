// Трезубец (TridentItem): замахнулся на 10 тиков и отпустил — бросок
import { damageOf, maxDamage } from '../../core/player/gear.ts';
import { sendThrow } from '../../editor/edit.ts';
import { own, pinv, spend, wear } from '../inv.ts';
import { sound } from '../sound.ts';
import { st } from '../state.ts';
import { aimed, held, me, moved, since, type Item } from './item.ts';

let from = 0;
export const trident: Item = {
  aims: true, touch: true, use: () => { },
  hold: () => { const it = pinv.items[st.slot]; if (!(own.survival && it && damageOf(it) >= maxDamage(it) - 1)) from = performance.now(); return true; }, cancel: () => { from = 0; }, // nextDamageWillBreak — не бросается
  release: () => {
    const t = from ? since(from) : 0, w = me.w; from = 0; if (!w || held() !== 'trident' || t < 10) return;
    wear(); const it = pinv.items[st.slot]; sound('item.trident.throw'); sendThrow({ what: 'trident', ...aimed(w), move: moved(w), onGround: w.onGround, item: it ? { ...it, count: 1 } : undefined }); spend();
  },
  using: () => from && held() === 'trident' ? { kind: 'trident', t: since(from) } : null,
};
