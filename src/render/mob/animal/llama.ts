// Лама и лама торговца (LlamaModel, LlamaDecorLayer): окрас, сундуки по бокам, ковёр или попона торговца
import type { Layer, MobLook } from '../view.ts';
import { quadruped } from '../pose.ts';
import { horseCoat } from './horse.ts';

const look = (trader: boolean): MobLook => ({
  layers: v => {
    const { skin, armor } = horseCoat(v), b = v.baby ? '_baby' : '', worn = armor && !v.baby ? armor : trader ? 'trader_llama' + b : '', l: Layer[] = [{ m: 'llama' + b, t: `llama/llama_${skin}${b}` }];
    if (worn) l.push({ m: `llama${b}_decor`, t: 'equipment/llama_body/' + worn, lift: 1 }); return l;
  },
  dress: v => { for (const n of ['left_chest', 'right_chest']) if (v.parts[n]) v.parts[n].visible = !v.baby && horseCoat(v).pack; },
  pose: quadruped,
});
export const llama = look(false), trader_llama = look(true);
