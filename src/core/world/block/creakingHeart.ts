// Сердце скрипуна (CreakingHeartBlock): поставили между брёвнами бледного дуба или рядом что-то сменилось — оживает. Скрипун — entity/creakingHeart.ts
import type { Block } from './block.ts';
import { rooted } from './entity/creakingHeart.ts';
import { container } from './container.ts';

export const creakingHeart: Block = {
  ...container, analog: (r, x, y, z, i) => i.p.creaking_heart_state === 'uprooted' ? 0 : r.onHeart?.(x, y, z)?.signal ?? 0,
  arrive: (r, _x, _y, _z, _i, k) => r.schedule(k, 1), shaped: (r, _x, _y, _z, _i, k) => { r.schedule(k, 1); },
  tick: (r, x, y, z, i) => { const s = r.get(x, y, z)!; if (i.p.creaking_heart_state === 'uprooted' && rooted((a, b, c) => r.get(a, b, c), x, y, z, s)) r.setBlockAndUpdate(x, y, z, s.replace('state=uprooted', 'state=' + (r.onHeart?.(x, y, z)?.awake ? 'awake' : 'dormant'))); },
};
