// Козий рог (InstrumentItem): один из восьми звуков, слышно на 256 блоков; снова — через 7 секунд. ponytail: в левой руке не трубит
import { sendNoise } from '../../editor/edit.ts';
import { pinv, usedNow } from '../inv.ts';
import { sound, warm } from '../sound.ts';
import { st } from '../state.ts';
import { held, since, type Item } from './item.ts';

const TUNES = ['ponder', 'sing', 'seek', 'feel', 'admire', 'call', 'yearn', 'dream'], LAST = 140;
let from = -1e9, on = false, ready = '';
const tune = () => { const c = pinv.items[st.slot]?.components as Record<string, string> | undefined; return 'item.goat_horn.sound.' + Math.max(0, TUNES.indexOf(String(c?.['minecraft:instrument'] ?? '').replace(/^minecraft:|_goat_horn$/g, ''))); };
const stop = () => { on = false; };
const blow = () => { if (since(from) < LAST) return; from = performance.now(); on = true; sound(tune(), 16); usedNow(); sendNoise('instrument_play'); };
export const goatHorn: Item = {
  aims: true, touch: true, use: () => { }, hold: () => { blow(); return true; }, tap: blow, release: stop, cancel: stop,
  using: () => on && held() === 'goat_horn' && since(from) < LAST ? { kind: 'horn', t: since(from) } : null,
  tick: () => { if (held() !== 'goat_horn') { on = false; return; } const t = tune(); if (t !== ready) { ready = t; warm(t); } }, // взял в руку — звук качается заранее
};
