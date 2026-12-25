// Стойка для брони (ArmorStandModel, ArmorStandRenderer): палки и доска, на них — броня; от удара качается
import { bare, equipSlot, type It } from '../../../core/player/inventory.ts';
import { equipSound } from '../../../client/stateSound.ts';
import { sound } from '../../../client/sound.ts';
import { headItem, inHand, wearer } from '../../armor.ts';
import { lerp, state, type MobLook } from '../view.ts';

const D = Math.PI / 180, S = state(() => ({ wear: wearer(1), hat: headItem(), hand: inHand() })), worn = (coat: string) => (coat ? JSON.parse(coat) : [null, null, null, null]) as (It | null)[]; // пятое — в левой руке, шестое — видны руки, а доски нет (окно кузнечного стола)
const POSE: Record<string, number[]> = { left_arm: [-10, 0, -10], right_arm: [-15, 0, 10], left_leg: [-1, 0, -1], right_leg: [1, 0, 1] }; // DEFAULT_*_POSE
export const armor_stand: MobLook = {
  layers: () => [{ m: 'armor_stand', t: 'armorstand/armorstand' }],
  frame: (v, pt) => { if (v.sw || v.swO) v.obj.rotation.y += Math.sin(lerp(pt, v.swO, v.sw || 7) / 1.5 * Math.PI) * 3 * D; },
  pose: (v, { P }) => {
    if (!P.head) return; P.head.rotation.set(0, 0, 0); for (const n in POSE) P[n].rotation.set(POSE[n][0] * D, POSE[n][1] * D, POSE[n][2] * D); P.base_plate.rotation.y = -v.yaw * D; if (P.hat) P.hat.visible = false;
    const l = worn(v.coat), s = S(v), arms = !!l[5]; P.base_plate.visible = !arms; s.hand(P.left_arm, l[4] ?? null);
    for (const n of ['left_arm', 'right_arm']) for (const m of P[n].children) if (!m.userData.armor) m.visible = arms; // рук нет (ShowArms), а рукава нагрудника — есть
    s.wear(P, l.slice(0, 4)); const h = l[3]; s.hat(P.head, h && !/_helmet$/.test(h.id) && equipSlot(h.id) === 39 ? h : null);
  },
  changed: (v, was) => { const a = worn(was.coat), b = worn(v.coat); for (let i = 0; i < 4; i++) if (b[i] && b[i]!.id !== a[i]?.id) sound(equipSound(bare(b[i]!.id)), 1, 1, [v.goal.x + .5, v.goal.y + .5, v.goal.z + .5]); }, // LivingEntity.onEquipItem
};
