// Яйцо (ThrownEgg): обычное, коричневое, голубое. Разбилось — одно из восьми с цыплёнком (вид — по яйцу), одно из 32 таких — сразу с четырьмя
import { GameRandom } from '../../random.ts';
import { plain, type Throw } from './throw.ts';

export const egg: Throw = {
  ...plain, hit: (w, e, _from, at) => {
    const g = w.luck === null ? null : new GameRandom(w.luck), roll = (n: number) => g ? g.int(n) : Math.floor(w.env.random() * n); if (roll(8)) return;
    for (let n = roll(32) ? 1 : 4; n > 0; n--) if (!w.env.chick?.(e.what, at[0], at[1], at[2], Math.atan2(e.vx, e.vz) * 180 / Math.PI)) break; // тесно — не вылупится
  },
};
