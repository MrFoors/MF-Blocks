// Ракета (FireworkRocketItem): ПКМ по блоку — пустить; летишь на элитрах — разгоняет (item/elytra.ts). ponytail: из левой руки не пускается
import { sendRocket } from '../../editor/edit.ts';
import { pinv, spend } from '../inv.ts';
import { st } from '../state.ts';
import { boost } from './elytra.ts';
import type { Hit, Item } from './item.ts';

const launch = (h: (Hit & { point?: { x: number, y: number, z: number } }) | null) => {
  const item = pinv.items[st.slot]?.components; if (boost(item)) { spend(); return true; } if (!h) return false;
  const p = h.point ?? h.pos; sendRocket([p.x, p.y, p.z].map((v, i) => v + .5 + h.normal[i] * .15), item); spend(); return true;
};
export const firework: Item = { use: launch, place: launch };
