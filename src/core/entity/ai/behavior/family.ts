// Дети жителей (VillagerMakeLove): оба сыты и взрослые, подошли друг к другу, через 14–16 секунд съели запас. Есть свободная кровать, до которой дойти, — родился ребёнок,
// кровать его; нет — злые частицы. Еду тратят в любом случае
import type { Mob } from '../../mob.ts';
import { FOOD, points, take } from '../../npc/bag.ts';
import type { Brain } from '../brain.ts';
import { lasting, mindOf, type Act } from '../mind.ts';
import { together } from './look.ts';
import { folk } from './trade.ts';

const FULL = 12, id = (i: { id: string }) => i.id.replace('minecraft:', '');
/** Villager.canBreed */
export const ready = (e: Mob) => (folk(e).food ?? 0) + points(e) >= FULL && !e.bed && e.age === 0;
/** eatAndDigestFood: доел из мешка до сытости и потратил её */
function eat(e: Mob) {
  const v = folk(e); let f = v.food ?? 0; for (const s of [...e.pack ?? []]) { const k = FOOD[id(s)]; if (!k || f >= FULL) continue; const n = Math.min(s.count, Math.ceil((FULL - f) / k)); f += n * k; take(e, s, n); }
  v.food = f - FULL;
}
/** takeVacantBed. ponytail: игра берёт первую по своему порядку хранения, мы — ближнюю */
function bed(b: Brain) { const { places } = b.env, p = places.near(b.cell(), 48, t => t === 'home', 'free').find(p => b.createTo([p.at], 1)?.ok); if (p) places.take(p.at); return p?.at; }

export function love(b: Brain): Act {
  const { env, e } = b; let due = 0; const mate = () => mindOf(b).get('breed') as Mob | undefined;
  const can = () => { const o = mate(); return !!o && o.type === 'villager' && o.hp > 0 && !o.removed && !!mindOf(b).get('seen')?.has(o) && ready(e) && ready(o); };
  return lasting(b, ['breed', 'seen'], {
    min: 350, can, keep: t => t <= due && can(), start: t => { together(b, mate()!); due = t + 275 + b.rnd.int(50); }, stop: () => mindOf(b).forget('breed'),
    tick: t => {
      const o = mate()!; if (b.far(o) > 5) return; together(b, o);
      if (t < due) { if (b.rnd.int(35) === 0) { env.hearts(o, 5); env.hearts(e, 5); } return; }
      eat(e); eat(o); const home = bed(b); if (!home) { env.hearts(o, 5, 'angry'); env.hearts(e, 5, 'angry'); return; }
      const c = env.heir(e, o); (c.mem ??= {}).home = home; env.hearts(c, 5);
    },
  });
}
