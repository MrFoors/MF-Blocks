// Странствующий торговец (WanderingTraderRenderer): модель жителя, своя картинка; невидимый — видно только то, что в руках
import type { MobLook, View } from '../view.ts';
import { villager, ware } from './villager.ts';

const GONE = 64, hide = (v: View) => { for (const [m] of v.meshes) m.visible = !(v.act & GONE); };
export const wandering_trader: MobLook = {
  layers: () => [{ m: 'wandering_trader', t: 'wandering_trader/wandering_trader' }], pose: villager.pose, dress: hide,
  built: v => { ware(v); hide(v); }, changed: (v, was) => { if (v.coat !== was.coat) ware(v); },
};
