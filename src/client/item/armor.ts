// Броня: надеть из руки (Equippable.swapWithEquipmentSlot) — снятое в руку; голова и тыква — только через инвентарь
import { charmsOf } from '../../core/player/charms.ts';
import { equipSlot } from '../../core/player/inventory.ts';
import { own, pinv, toBar, usedNow } from '../inv.ts';
import { sound } from '../sound.ts';
import { equipSound } from '../stateSound.ts';
import { st } from '../state.ts';
import type { Item } from './item.ts';

let at = 0; const worn: string[] = [];
export const armor: Item = {
  use: () => {
    const it = pinv.items[st.slot], to = it ? equipSlot(it.id) : -1; if (!it || to < 36) return false;
    const held = performance.now() - at < 350; at = performance.now(); if (held) return true; // кнопка зажата — не меняем туда-сюда
    const was = pinv.items[to]; if (own.survival && charmsOf(was).binding_curse) return true; /* не снять */ usedNow(); pinv.items[to] = { ...it, count: 1 }; if (own.survival) pinv.items[st.slot] = was; toBar(); return true;
  },
  tick: () => { for (let i = 36; i < 40; i++) { const id = pinv.items[i]?.id ?? ''; if (id !== worn[i]) { if (id && worn[i] !== undefined) sound(equipSound(id)); worn[i] = id; } } }, // LivingEntity.onEquipItem — из руки и из окна
};
