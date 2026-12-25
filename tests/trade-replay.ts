// Торговля в сценах (tests/scenes.test.ts): действия "job" и "trade" записывателя и вид сделок — как он их пишет. Покупка — через то же окно, что у игрока (core/player/merchant.ts)
import type { Core } from '../src/server/core.ts';
import type { Mob } from '../src/core/entity/mob.ts';
import { cost, type Good } from '../src/core/entity/npc/trade.ts';
import { folk, tradeOf } from '../src/core/entity/ai/behavior/trade.ts';
import { mindOf } from '../src/core/entity/ai/mind.ts';
import { Inv } from '../src/core/player/inventory.ts';
import { Shop } from '../src/core/player/merchant.ts';

const near = (c: Core, a: any[]) => c.sim.filter(e => /^(villager|wandering_trader)$/.test((e as Mob).type)).sort((p, q) => (p.x - a[2]) ** 2 + (p.y - a[3]) ** 2 + (p.z - a[4]) ** 2 - (q.x - a[2]) ** 2 - (q.y - a[3]) ** 2 - (q.z - a[4]) ** 2)[0] as Mob;
/** true — это действие торговли */
export function tradeAct(c: Core, a: any[]) {
  if (!/^(job|trade|greet)$/.test(a[1])) return false; const e = near(c, a), v = folk(e), b = c.mobs.brain(e);
  if (a[1] === 'greet') { mindOf(b).set('mate', b.env.player()); return true; }
  if (a[1] === 'job') { if (v.job !== a[5]) v.deals = undefined; v.job = a[5]; v.type = a[6]; v.rank = a[7]; return true; }
  if (!a[5]) { c.handle({ t: 'trade', id: e.id, close: true }); return true; }
  if (!tradeOf(b).open) c.mobs.use(e, '');
  for (const i of a[5]) {
    const s = new Shop(new Inv(), JSON.parse(JSON.stringify(v.deals)), { buy: k => c.handle({ t: 'trade', id: e.id, buy: k }), say: ok => c.handle({ t: 'trade', id: e.id, say: ok }), drop: () => { } }), d = s.deals[i]; if (!d) continue;
    s.pick = i; s.menu.slots[0].set({ ...d.a, count: cost(d) }); if (d.b) s.menu.slots[1].set(d.b); s.menu.quick(2);
  }
  return true;
}
const word = (g?: Good | null) => g ? g.id.replace('minecraft:', '') + ':' + g.count : '', canon = (v: any): any => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v;
/** сделки изменились — строка записи: [тик, номер, профессия, уровень, опыт, пополнений, торгует ли, что в руке, сделки] */
export function tradeLog(c: Core, tick: number, last: Map<number, string>, out: any[]) {
  for (const e of c.sim as Mob[]) { const v = e.vil; if (!v?.deals) continue; const s = tradeOf(c.mobs.brain(e));
    const row = canon([e.id, v.job, v.rank, v.xp, v.stocked ?? 0, s.open, word(s.hand), v.deals.map(d => [word(d.a), cost(d), word(d.b), d.out, d.uses, d.max, d.xp, d.k, d.demand])]), key = JSON.stringify(row); if (last.get(e.id) !== key) { last.set(e.id, key); out.push([tick, ...row]); } }
}
export const tradeWant = (rec: any) => ((rec?.trades ?? []) as any[]).map(r => canon([...r.slice(0, 8), r[8].map((d: any[]) => [...d.slice(0, 7), Math.fround(d[7]), d[8]])]));
/** clock — время мира игры в начале сцены: от него — новый день у торговца */
export const tradeClock = (e: Mob, clock?: number) => { if (clock) folk(e).stock = -clock; };
/** мешок жителя изменился — строка записи: [тик, номер, восемь мест: «предмет:сколько» или «»] */
export function bagLog(c: Core, tick: number, last: Map<number, string>, out: any[]) {
  for (const e of c.sim as Mob[]) { if (e.type !== 'villager') continue; const l = Array.from({ length: 8 }, (_, i) => word(e.pack?.find(s => s.Slot === i))), key = l.join(), was = last.get(e.id); last.set(e.id, key); if (key !== was && (was !== undefined || e.pack?.length)) out.push([tick, e.id, l]); }
}
