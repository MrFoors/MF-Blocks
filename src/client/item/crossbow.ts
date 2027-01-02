// Арбалет (CrossbowItem): зажал — заряжается 1.25 с, заряд держится; следующее нажатие — выстрел; отпустил раньше — не зарядился
import { sendThrow } from '../../editor/edit.ts';
import { toast } from '../../editor/tools.ts';
import { charmsOf, loadTime } from '../../core/player/charms.ts';
import { feat } from '../feats.ts';
import { pinv, wear } from '../inv.ts';
import { st } from '../state.ts';
import { sound } from '../sound.ts';
import { aimed, arrow, held, me, moved, since, type Item } from './item.ts';

const charms = () => charmsOf(pinv.items[st.slot]); let CHARGE = 1250; // мс
let loaded: ReturnType<typeof arrow> = null, timer: any = 0, from = 0, said = 0;
const stop = () => { clearTimeout(timer); timer = 0; };
function fire() {
  const w = me.w, item = loaded; if (!item || !w) return false; loaded = null; const c = charms(); sound('item.crossbow.shoot'); feat('shot_crossbow', { item: pinv.items[st.slot] }); if (c.multishot) for (const k of [.63, .43]) sound('item.crossbow.shoot', 1, 1 / (Math.random() * .5 + 1.8) + k); sendThrow({ what: 'crossbow', ...aimed(w), move: moved(w), onGround: w.onGround, item, charms: c }); wear(c.multishot ? 3 : 1); return true;
}
function charge() {
  stop(); if (!arrow(false)) return; CHARGE = loadTime(charms().quick_charge) * 50; from = performance.now(); said = 0;
  timer = setTimeout(() => { timer = 0; const it = held() === 'crossbow' ? arrow(true) : null; if (!it) return; loaded = it; sound('item.crossbow.loading_end', 1, 1 / (Math.random() * .5 + 1) + .2); navigator.vibrate?.(30); toast('Арбалет заряжен'); }, CHARGE);
}
export const crossbow: Item = {
  aims: true, touch: true, use: () => { }, hold: () => { if (!fire()) charge(); return true; }, tap: fire, ready: () => !!loaded, release: stop, cancel: stop,
  using: () => held() !== 'crossbow' ? null : loaded ? { kind: 'loaded' } : timer ? { kind: 'crossbow', t: since(from) * 1250 / CHARGE } : null,
  tick: () => { // onUseTick
    if (!timer) return; const k = (performance.now() - from) / CHARGE;
    if (k >= .2 && !said) { said = 1; const l = charms().quick_charge; sound(l ? 'item.crossbow.quick_charge_' + Math.min(3, l) : 'item.crossbow.loading_start', .5); } if (k >= .5 && said < 2) { said = 2; if (!charms().quick_charge) sound('item.crossbow.loading_middle', .5); }
  },
};
