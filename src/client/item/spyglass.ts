// Подзорная труба (SpyglassItem): держишь ПКМ — приближает в 10 раз; взгляд медленнее в 8 раз, вокруг — рамка (Hud.extractSpyglassOverlay)
import * as mc from '../../core/assets/mc.ts';
import { Ray, Vector3 } from 'three';
import { mobAt } from '../../render/mobs.ts';
import { cam } from '../../render/scene.ts';
import { feat, you } from '../feats.ts';
import { cast, thruFluid } from '../input.ts';
import { OFFHAND } from '../../core/player/inventory.ts';
import { usedNow } from '../inv.ts';
import { st } from '../state.ts';
import { sound } from '../sound.ts';
import { held, me, offHeld, since, type Item } from './item.ts';

let from = 0, left = false; const up = () => !!from && (left ? offHeld() : held()) === 'spyglass', el = document.createElement('div'); el.id = 'scope'; el.hidden = true; document.getElementById('walkUI')!.prepend(el);
const stop = () => { if (!from) return; from = 0; sound('item.spyglass.stop_using'); };
/** смотрит в трубу от первого лица */
export const scoping = () => up() && !me.view;
/** каждый кадр: рамка */
export function drawScope() { const on = scoping(); if (el.hidden !== on) return; el.hidden = !on; if (on && !el.firstChild) el.innerHTML = `<i style="background-image:url(${mc.texUrl('misc/spyglass_scope')})"></i>`; }
export const spyglass: Item = {
  aims: true, touch: true, off: true, use: () => { }, hold: off => { from = performance.now(); left = off; sound('item.spyglass.use'); usedNow(off ? OFFHAND : st.slot); return true; }, release: stop, cancel: stop, leave: () => { from = 0; el.hidden = true; },
  using: () => up() ? { kind: 'spyglass', t: since(from), off: left } : null,
  tick: () => { if (up()) { const d = cam.getWorldDirection(new Vector3()), b = cast(null, thruFluid), q = mobAt(new Ray(cam.position, d), Math.min(100, b?.dist ?? 100)); if (q) feat('using_item', { item: { id: 'minecraft:spyglass', count: 1 }, player: { ...you(), eyes: q.type } }); } if (from && (!up() || since(from) >= 1200)) stop(); }, // убрал из рук или минута прошла (USE_DURATION)
};
