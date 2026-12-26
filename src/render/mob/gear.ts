// Броня и вещь в руке у монстров (HumanoidArmorLayer, CustomHeadLayer, ItemInHandLayer). Лук скелета рисует сам скелет (monster/skeleton.ts), оружие пиглина — пиглин
import { bare, equipSlot, type It } from '../../core/player/inventory.ts';
import { equipSound } from '../../client/stateSound.ts';
import { sound } from '../../client/sound.ts';
import { headItem, inRight, wearer } from '../armor.ts';
import type { View } from './view.ts';

type Dress = { wear: ReturnType<typeof wearer>, hat: ReturnType<typeof headItem>, hand: ReturnType<typeof inRight>, baby: boolean, was: string, kit: (It | null)[] };
const all = new WeakMap<View, Dress>(), NONE = [null, null, null, null, null] as (It | null)[];
/** надеть то, что прислало ядро; зовётся, когда модель собрана или вещи сменились */
export function dressUp(v: View, gear = '') {
  let d = all.get(v); if (!d && !gear || !v.parts.head) return; const fresh = !d; if (!d || d.baby !== v.baby) all.set(v, d = { wear: wearer(0, v.baby), hat: headItem(), hand: inRight(v.baby, /skeleton|stray|bogged|parched/.test(v.type) ? 1 : 0), baby: v.baby, was: '', kit: NONE });
  if (d.was !== gear) { const kit = gear ? JSON.parse(gear) as (It | null)[] : NONE; if (!fresh) kit.forEach((q, i) => { if (q && i < 4 && q.id !== d!.kit[i]?.id) sound(equipSound(bare(q.id)), 1, 1, [v.goal.x + .5, v.goal.y + .5, v.goal.z + .5]); }); d.kit = kit; d.was = gear; } // onEquipItem
  const l = d.kit, h = l[3], t = l[4]; d.wear(v.parts, l.slice(0, 4)); d.hat(v.parts.head, h && !/_helmet$/.test(h.id) && (equipSlot(h.id) === 39 || /_banner$/.test(h.id)) ? h : null); if (v.parts.right_arm) d.hand(v.parts.right_arm, t && bare(t.id) !== 'bow' && !/^(vindicator|pillager)$/.test(v.type) ? t : null);
}
