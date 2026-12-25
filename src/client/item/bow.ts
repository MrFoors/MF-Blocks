// Лук (BowItem): зажал — натягивает, отпустил — выстрел; сила — по времени натяжения (getPowerForTime)
import { sendThrow } from '../../editor/edit.ts';
import { wear } from '../inv.ts';
import { sound } from '../sound.ts';
import { aimed, arrow, held, me, moved, since, type Item } from './item.ts';

let from = 0; // когда начал натягивать
export const bow: Item = {
  aims: true, touch: true, use: () => { },
  hold: () => { if (arrow(false)) from = performance.now(); return true; }, cancel: () => { from = 0; },
  release: () => {
    if (!from) return; const t = Math.round(since(from)), w = me.w; from = 0; const it = w && held() === 'bow' && arrow(t >= 3); if (!w || !it) return; // слабее 0.1 (3 тика) — не выстрел, стрела остаётся
    const f = Math.min(1, t / 20), power = Math.min(1, (f * f + f * 2) / 3); sound('entity.arrow.shoot', 1, 1 / (Math.random() * .4 + 1.2) + power * .5);
    sendThrow({ what: 'bow', ...aimed(w), move: moved(w), onGround: w.onGround, held: t, item: it }); if (t >= 3) wear();
  },
  using: () => held() === 'bow' && from ? { kind: 'bow', t: since(from) } : null,
};
