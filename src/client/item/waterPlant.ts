// Кувшинка и икра (PlaceOnWaterBlockItem): луч останавливается на воде-источнике, блок встаёт над ней; кувшинка — и на лёд
import * as mc from '../../core/assets/mc.ts';
import { K, P, edit, world } from '../../editor/edit.ts';
import { hooks } from '../input.ts';
import { blockSound } from '../sound.ts';
import { water } from './bucket.ts';
import { held, me, usedUp, type Hit, type Item } from './item.ts';

function put(k: string | null | undefined) {
  if (!k) return false; const [x, y, z] = P(k), at = K(x, y + 1, z), s = 'minecraft:' + held(); if (!mc.yields(world.get(at), held())) return false;
  if (!mc.survives(s, (a, b, c) => world.get(K(x + a, y + 1 + b, z + c)), y + 1 - world.min, world.maxY() + 1 - world.min) || hooks.blocked?.([[at, s]])) return false;
  edit([[at, s]]); blockSound('place', s, me.w ? [x, y + 1, z] : undefined); usedUp(); return true;
}
export const waterPlant: Item = { use: (h: Hit | null) => { put(water(h) ?? h?.key); return true; }, wet: 'source', place: h => { put(h.key); } };
