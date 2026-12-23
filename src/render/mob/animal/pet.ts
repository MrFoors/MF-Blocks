// Общее у приручённых: ошейник цвета краски. Окрас приходит как «окрас:ошейник:здоровье» (petCoat в ядре)
import type { View } from '../view.ts';
import { dye } from '../skins.ts';

export const petCoat = (v: View) => { const [skin, collar, hp] = v.coat.split(':'); return { skin: skin && '_' + skin, collar, hp: +hp }; };
export const collar = (v: View) => { const c = petCoat(v).collar || 'red'; for (const [m, s] of v.dyed) m.material = dye(s, c, true)[v.red]; };
