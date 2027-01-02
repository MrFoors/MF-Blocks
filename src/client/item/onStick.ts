// Удочка с искажённым грибом и с морковью (FoodOnAStickItem): верхом на страйдере, на свинье — рывок; изнашивается на 1 и на 7, кончилась — просто удочка
import { STICKS } from '../../core/entity/steering.ts';
import { sendRideInput } from '../../editor/edit.ts';
import { dashes } from '../rideMob.ts';
import { feat } from '../feats.ts';
import { pinv, wear } from '../inv.ts';
import { st } from '../state.ts';
import { held, me, type Item } from './item.ts';

export const onStick: Item = { once: true, use: () => { const w = me.w; if (!w || !dashes()) return false; sendRideInput(0, 0, w.yaw, w.pitch, 1); feat('item_durability_changed', { item: pinv.items[st.slot] }); wear(held() === STICKS.pig ? 7 : 1, undefined, 'minecraft:fishing_rod'); return true; } };
