// Мотыга — пашня, лопата — тропинка (и гасит костёр), топор — снять кору, окисление, воск (HoeItem, ShovelItem, AxeItem)
import * as mc from '../../core/assets/mc.ts';
import { K, P, edit, world } from '../../editor/edit.ts';
import { wear } from '../inv.ts';
import { sound } from '../sound.ts';
import { toolSound } from '../stateSound.ts';
import { held, type Item } from './item.ts';

export const tool: Item = {
  place: h => {
    if (!h.key) return; const p = h.pos, s = world.get(h.key), to = mc.toolUse(held(), s, world.get(K(p.x, p.y + 1, p.z)), mc.dirOf(h.normal)); if (!to) return;
    const e = toolSound(held(), s ?? ''); if (e) sound(e, 1, 1, P(h.key)); edit([[h.key, to]]); wear();
  },
};
