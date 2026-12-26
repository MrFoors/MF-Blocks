// Арбалет (CrossbowItem): зажал — заряжается 1.25 с, заряд держится; следующее нажатие — выстрел; отпустил раньше — не зарядился
import { sendThrow } from '../../editor/edit.ts';
import { toast } from '../../editor/tools.ts';
import { wear } from '../inv.ts';
import { sound } from '../sound.ts';
import { aimed, arrow, held, me, moved, since, type Item } from './item.ts';

const CHARGE = 1250; // мс
let loaded: ReturnType<typeof arrow> = null, timer: any = 0, from = 0, said = 0;
const stop = () => { clearTimeout(timer); timer = 0; };
function fire() {
  const w = me.w, item = loaded; if (!item || !w) return false; loaded = null; sound('item.crossbow.shoot'); sendThrow({ what: 'crossbow', ...aimed(w), move: moved(w), onGround: w.onGround, item }); wear(); return true;
}
function charge() {
  stop(); if (!arrow(false)) return; from = performance.now(); said = 0;
  timer = setTimeout(() => { timer = 0; const it = held() === 'crossbow' ? arrow(true) : null; if (!it) return; loaded = it; sound('item.crossbow.loading_end', 1, 1 / (Math.random() * .5 + 1) + .2); navigator.vibrate?.(30); toast('Арбалет заряжен'); }, CHARGE);
}
export const crossbow: Item = {
  aims: true, touch: true, use: () => { }, hold: () => { if (!fire()) charge(); return true; }, tap: fire, ready: () => !!loaded, release: stop, cancel: stop,
  using: () => held() !== 'crossbow' ? null : loaded ? { kind: 'loaded' } : timer ? { kind: 'crossbow', t: since(from) } : null,
  tick: () => { // onUseTick
    if (!timer) return; const k = (performance.now() - from) / CHARGE;
    if (k >= .2 && !said) { said = 1; sound('item.crossbow.loading_start', .5); } if (k >= .5 && said < 2) { said = 2; sound('item.crossbow.loading_middle', .5); }
  },
};
