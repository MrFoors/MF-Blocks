// Странствующий торговец (WanderingTraderRenderer): модель жителя, своя картинка
import type { MobLook } from '../view.ts';
import { villager, ware } from './villager.ts';

export const wandering_trader: MobLook = {
  layers: () => [{ m: 'wandering_trader', t: 'wandering_trader/wandering_trader' }], pose: villager.pose,
  built: v => { ware(v); }, changed: (v, was) => { if (v.coat !== was.coat) ware(v); },
};
