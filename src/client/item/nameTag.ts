// Бирка (NameTagItem): даёт мобу имя. Его пишут на наковальне (ui/anvil.ts); в редакторе и творческом чистая бирка спросит имя сама
import { sendMobUse } from '../../editor/edit.ts';
import { st } from '../state.ts';
import { t } from '../text.ts';
import { own, pinv } from '../inv.ts';
import { me } from './item.ts';

/** нажали биркой на моба */
export function nameMob(id: number) {
  const it = pinv.items[st.slot], c = it?.components as Record<string, unknown> | undefined, name = c?.['minecraft:custom_name'] ?? (own.survival ? null : me.ask(t('mobName'))?.slice(0, 50)); if (!name) return;
  sendMobUse(id, 'name_tag', { id: 'minecraft:name_tag', count: 1, components: { ...c, 'minecraft:custom_name': name } });
}
