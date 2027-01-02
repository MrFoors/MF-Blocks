// Мешок (BundleItem.onUseTick): ПКМ — выбросить первую стопку, держишь — через полсекунды сыплются по одной раз в 2 тика, не дольше 10 с.
// Положить и достать — в окнах (core/player/inventory.ts, Menu.click). ponytail: из левой руки не сыплет
import { inBundle, isBundle, unstow } from '../../core/world/bundle.ts';
import { pinv, toBar, toss, usedNow } from '../inv.ts';
import { sound } from '../sound.ts';
import { st } from '../state.ts';
import { type Item } from './item.ts';

let n = -1; const stop = () => { n = -1; };
const pour = () => {
  const b = pinv.items[st.slot]; if (!isBundle(b) || !inBundle(b!).length) return; const [rest, got] = unstow(b!); pinv.items[st.slot] = rest; usedNow(); toBar(); toss(got!);
  for (const s of ['remove_one', 'drop_contents']) sound('item.bundle.' + s, .8, .8 + Math.random() * .4);
};
export const bundle: Item = {
  aims: true, touch: true, use: () => { }, hold: () => { n = 0; pour(); return true; }, tap: pour, release: stop, cancel: stop, leave: stop,
  using: () => n >= 0 && isBundle(pinv.items[st.slot]) ? { kind: 'bundle' } : null,
  tick: () => { if (n < 0) return; if (++n >= 200 || !isBundle(pinv.items[st.slot])) return stop(); if (n > 10 && n % 2 === 0) pour(); },
};
