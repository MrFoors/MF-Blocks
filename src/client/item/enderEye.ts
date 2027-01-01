// Око Эндера (EnderEyeItem): летит к ближайшей крепости — только в одиночном мире, где она есть. Вставить в рамку — core/world/touch.ts
import { sendEye, world } from '../../editor/edit.ts';
import { spend } from '../inv.ts';
import { sound } from '../sound.ts';
import { seek } from '../tiles.ts';
import { me, type Item } from './item.ts';

const use = () => {
  const w = me.w!, x = w.x + .5, y = w.y + .5, z = w.z + .5, h = w.height(); if (/^minecraft:end_portal_frame\b/.test(world.get(me.seen()?.key ?? '') ?? '')) return;
  void seek({ kinds: ['stronghold'], at: [x, y, z].map(Math.floor) }).then(f => { if (!f || me.w !== w) return; sound('entity.ender_eye.launch', 1, .33 + Math.random() * .17); sendEye([x, y + h * .5, z], [f.at[0], 0, f.at.at(-1)!]); spend(); }, e => console.error(e));
};
export const enderEye: Item = { use };
