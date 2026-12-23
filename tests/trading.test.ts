// Торговля (5е): то, чего нет в сценах mob-villager-{trades,buy,restock,show} (наборы, покупка, новый уровень, пополнение, показ товара — тик в тик с игрой): окно, расстояние, смерть, сохранение, цена
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { Inv, type It } from '../src/core/player/inventory.ts';
import { Shop } from '../src/core/player/merchant.ts';
import { cost, type Deal } from '../src/core/entity/npc/trade.ts';

const G = (id: string, count: number, components?: unknown): It => ({ id: 'minecraft:' + id, count, ...(components ? { components } : {}) }), deal = (a: It, out: It, o: Partial<Deal> = {}): Deal => ({ a, out, uses: 0, max: 12, xp: 2, k: .05, demand: 0, ...o });
const window = (deals: Deal[], items: Record<number, It>) => { const inv = new Inv(), bought: number[] = [], says: boolean[] = [], dropped: It[] = []; for (const i in items) inv.items[i] = items[i]; return { inv, bought, says, dropped, s: new Shop(inv, deals, { buy: i => bought.push(i), say: ok => says.push(ok), drop: it => dropped.push(it) }) }; };
const total = (inv: Inv, id: string) => inv.items.reduce((n, it) => n + (it?.id === 'minecraft:' + id ? it.count : 0), 0);
// нажал сделку — плата легла сама (из нескольких стопок), товар забрал — плата убыла, сделка посчитана; закрыл — остаток вернулся
{ const { inv, s, bought, says } = window([deal(G('wheat', 20), G('emerald', 1)), deal(G('emerald', 3), G('bow', 1), { b: G('book', 1) })], { 0: G('wheat', 15), 9: G('wheat', 10), 10: G('emerald', 5), 11: G('book', 2) });
  s.choose(0); assert.deepEqual([s.pay[0]?.count, s.now?.out.id], [25, 'minecraft:emerald']); s.menu.click(2); assert.deepEqual([s.menu.carried?.count, s.pay[0]?.count, s.now, bought.join()], [1, 5, null, '0']); assert.deepEqual([says[0], says.at(-1)], [true, false]);
  s.choose(1); assert.deepEqual([s.pay[0]?.id, s.pay[1]?.id, total(inv, 'wheat')], ['minecraft:emerald', 'minecraft:book', 5]); s.menu.quick(2); assert.deepEqual([total(inv, 'bow'), s.pay[0]?.count, s.pay[1]?.count], [1, 2, 1]);
  s.close(); assert.deepEqual([total(inv, 'emerald'), total(inv, 'book'), total(inv, 'wheat'), s.pay[0]], [3, 1, 5, null]); }
// плата в другом порядке; Shift — пока хватает и не распродано; полный инвентарь — на землю не теряется
{ const { s } = window([deal(G('emerald', 3), G('bow', 1), { b: G('book', 1) })], {}); s.menu.slots[0].set(G('book', 1)); s.menu.slots[1].set(G('emerald', 4)); assert.ok(s.now); s.menu.click(2); assert.deepEqual([s.pay[0], s.pay[1]?.count], [null, 1]); }
{ const { inv, s, bought } = window([deal(G('emerald', 1), G('bread', 6), { max: 5 })], { 0: G('emerald', 64) }); s.choose(0); s.menu.quick(2); assert.deepEqual([bought.length, total(inv, 'bread'), s.pay[0]?.count, s.now], [5, 30, 59, null]); }
{ const { inv, s, dropped } = window([], { 0: G('emerald', 9) }); s.menu.slots[0].set(G('stick', 3)); for (let i = 0; i < 36; i++) inv.items[i] = G('stone', 64); s.close(); assert.deepEqual(dropped, [G('stick', 3)]); }
// getCostA: спрос дороже, но не больше стопки; отрицательный — не дешевле
assert.deepEqual([0, 5, -32, 999].map(demand => cost(deal(G('wheat', 20), G('emerald', 1), { demand }))), [20, 25, 20, 64]);

const set = (live?: any) => {
  const sent: any[] = [], c = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: Math.random }, m => sent.push(JSON.parse(JSON.stringify(m)))), w = new World(); for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) w.set(`${x},0,${z}`, 'minecraft:stone');
  c.handle({ t: 'load', world: w.dump(), live }); c.stop(); c.mobs.clock = 1000; const run = (n: number) => { for (let i = 0; i < n; i++) { c.stop(); c.tick(1); } c.stop(); }, at = (x: number, hold = '') => { c.handle({ t: 'player', box: [x - .3, 1, .2, x + .3, 2.8, .8], guard: { inv: false, diff: 2, eye: 1.62, hold: [hold] } }); c.stop(); };
  const say = (a: any) => { c.handle(a); c.stop(); }, last = () => sent.filter(m => m.t === 'shop').at(-1); return { c, sent, run, at, say, last };
};
const farmer = (c: Core, xp = 1) => { const e = c.mobs.spawn('villager', .5, 1, .5)!; e.vil = { type: 'plains', job: 'farmer', rank: 1, xp }; return e; };
// открыл: сделки пришли, житель стоит рядом и смотрит на игрока; отошёл на 8 блоков — окно закрылось; ребёнок, спящий, безработный — нет
{ const { c, run, at, say, last } = set(), e = farmer(c); at(3.5); say({ t: 'mobUse', id: e.id, item: '' }); assert.deepEqual([last().shop.deals.length, last().shop.n, last().shop.job], [2, 0, 'farmer']); run(120); assert.ok(last().shop && Math.hypot(e.x - 3.5, e.z - .5) < 3.7, 'рядом'); const yaw = Math.atan2(-(3.5 - e.x), .5 - e.z) * 180 / Math.PI; assert.ok(Math.abs(((e.head - yaw) % 360 + 540) % 360 - 180) < 12, 'смотрит');
  at(e.x + 8.5); run(1); assert.equal(last().shop, undefined); const kid = c.mobs.spawn('villager', 5, 1, 5)!; c.mobs.setAge(kid, -100); kid.vil = { type: 'plains', job: 'farmer', rank: 1, xp: 1 }; const n = last(); say({ t: 'mobUse', id: kid.id, item: '' }); assert.ok(kid.vil!.no); const free = c.mobs.spawn('villager', 7, 1, 5)!; say({ t: 'mobUse', id: free.id, item: '' }); assert.ok(free.vil!.no); assert.deepEqual(last(), n); }
// покупка: ответ со счётчиком, распроданное не продаёт; умер — закрылось; закрыл сам — можно открыть снова
{ const { c, run, at, say, last } = set(), e = farmer(c); at(2.5); say({ t: 'mobUse', id: e.id, item: '' }); say({ t: 'trade', id: e.id, buy: 0, n: 1 }); assert.deepEqual([last().shop.n, last().shop.deals[0].uses], [1, 1]); e.vil!.deals![1].uses = e.vil!.deals![1].max; const xp = e.vil!.xp; say({ t: 'trade', id: e.id, buy: 1, n: 2 }); assert.deepEqual([last().shop.n, e.vil!.xp], [2, xp]);
  say({ t: 'trade', id: e.id, close: true }); say({ t: 'trade', id: e.id, buy: 0, n: 3 }); assert.equal(e.vil!.deals![0].uses, 1, 'закрыто — не продаёт'); say({ t: 'mobUse', id: e.id, item: '' }); assert.equal(last().shop.n, 0); c.mobs.hurt(e, 100); run(1); assert.equal(last().shop, undefined); }
// перезаход: сделки, счётчики, опыт на месте; старое сохранение без сделок — придумает
{ const a = set(), e = farmer(a.c); a.at(2.5); a.say({ t: 'mobUse', id: e.id, item: '' }); a.say({ t: 'trade', id: e.id, buy: 0, n: 1 }); a.say({ t: 'liveDump' }); const live = a.sent.filter(m => m.t === 'live').at(-1).live, d = set(live), q = d.c.sim.find(e => (e as any).type === 'villager') as any; assert.deepEqual(q.vil.deals, JSON.parse(JSON.stringify(e.vil!.deals))); assert.equal(q.vil.xp, e.vil!.xp); }
// игрок показал изумруд — у жителя в руках товар, клиенту виден; убрал — пусто
{ const { c, run, at, sent } = set(), e = farmer(c); e.vil!.deals = [deal(G('emerald', 1), G('bread', 6))]; at(2.5, 'emerald'); const hand = () => sent.filter(m => m.t === 'mobs').flatMap(m => m.set).at(-1)?.[13].includes('bread'); for (let i = 0; i < 600 && !hand(); i++) { run(1); c.flushNow(); at(e.x + 2, 'emerald'); } assert.ok(hand(), 'показывает'); at(e.x + 2); for (let i = 0; i < 60 && hand(); i++) { run(1); c.flushNow(); } assert.ok(!hand(), 'убрал'); }
console.log('trading ok');
