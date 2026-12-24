// Удочка с искажённым грибом (FoodOnAStickItem): верхом на страйдере — рывок, изнашивается на 1
import { sendRideInput } from '../../editor/edit.ts';
import { dashes } from '../rideMob.ts';
import { wear } from '../inv.ts';
import { me, type Item } from './item.ts';

export const onStick: Item = { once: true, use: () => { const w = me.w; if (!w || !dashes()) return false; sendRideInput(0, 0, w.yaw, w.pitch, 1); wear(1); return true; } };
