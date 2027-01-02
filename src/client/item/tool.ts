// Мотыга — пашня, лопата — тропинка (и гасит костёр), топор — снять кору, окисление, воск (HoeItem, ShovelItem, AxeItem)
import * as mc from '../../core/assets/mc.ts';
import { K, P, edit, world } from '../../editor/edit.ts';
import { usedNow, wear } from '../inv.ts';
import { sound } from '../sound.ts';
import { toolSound } from '../stateSound.ts';
import { held, type Hit, type Item } from './item.ts';

/** предмет в руке превратил блок (со звуком) */
export function turn(h: Hit) {
  if (!h.key) return false; const p = h.pos, s = world.get(h.key), to = mc.toolUse(held(), s, world.get(K(p.x, p.y + 1, p.z)), mc.dirOf(h.normal)); if (!to) return false;
  const e = toolSound(held(), s ?? ''); if (e) sound(e, 1, 1, P(h.key)); edit(mc.bothHalves((x, y, z) => world.at(x, y, z), p.x, p.y, p.z, to)); return true;
}
export const tool: Item = { place: h => { if (turn(h)) { usedNow(); wear(); } } };
