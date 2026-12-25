// Зелье (PotionItem): выпить, вылить воду на землю — станет грязью; бросить взрывное и туманное (ThrowablePotionItem). Что внутри — core/world/potion.ts
import { brewIn } from '../../core/world/potion.ts';
import { P, edit, sendThrow } from '../../editor/edit.ts';
import { pinv, spend } from '../inv.ts';
import { sound } from '../sound.ts';
import { st } from '../state.ts';
import { food } from './food.ts';
import { aimed, held, me, moved, type Item } from './item.ts';

const stack = () => pinv.items[st.slot];
export const potion: Item = { ...food, use: (h, s) => {
  if (!h?.key || !s || h.normal[1] < 0 || !/^minecraft:(dirt|coarse_dirt|rooted_dirt)$/.test(s) || brewIn(stack()?.components).id !== 'water') return false;
  sound('entity.generic.splash', 1, 1, P(h.key)); sound('item.bottle.empty', 1, 1, P(h.key)); edit([[h.key, 'minecraft:mud']]); spend('glass_bottle'); return true;
} };
export const flask: Item = { once: true, use: () => {
  const w = me.w!, it = stack(), n = held(); sound(`entity.${n}.throw`, .5, .4 / (Math.random() * .4 + .8)); sendThrow({ what: n, ...aimed(w), move: moved(w), onGround: w.onGround, item: it ? { id: it.id, count: 1, components: it.components } : undefined }); spend();
} };
