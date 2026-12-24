// Сущности переживают перезаход: вагонетка (с предметами и скоростью), предмет на земле, TNT, падающий блок, стрела, опыт. Проверка: npm test
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { World, ck } from '../src/core/world/world.ts';
import { plain } from '../src/server/protocol.ts';

const mk = () => { const sent: any[] = [], c = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: () => .5 }, m => sent.push(m));
  return { c, sent, dump: () => { c.handle({ t: 'liveDump' }); return sent.pop().live; } }; };
const w = new World(); for (let x = 0; x < 9; x++) { w.set(`${x},0,0`, 'minecraft:stone'); w.set(`${x},1,0`, 'minecraft:rail[shape=east_west,waterlogged=false]'); }
const a = mk(); a.c.handle({ t: 'load', world: w.dump() }); a.c.stop();
a.c.handle({ t: 'cart', k: '4,1,0', what: 'chest_minecart' }); const cart = a.c.sim[0] as any; cart.cont = { Items: [{ Slot: 2, id: 'minecraft:diamond', count: 5 }] }; cart.vx = .1;
a.c.items.spawn(2.5, 5, .5, { id: 'minecraft:apple', count: 3 }, [0, 0, 0]); a.c.tnt.spawn(3.5, 9, .5); a.c.falling.spawn(5, 20, 0, 'minecraft:sand');
a.c.handle({ t: 'xp', pos: [6.5, 5, .5], n: 3 }); a.c.xp.shootFrom('bow', 1.5, 5, .5, 1.6, 0, 0, [0, 0, 0], true, 20);
a.c.handle({ t: 'rod', pos: [7.5, 3, .5], eye: 1.6, yaw: 0, pitch: 0 }); // поплавок не сохраняется
for (let i = 0; i < 5; i++) a.c.level.tick(); a.c.stop();
const live = JSON.parse(JSON.stringify(a.dump())), sim = live.sim; assert.ok(plain(live), 'простые данные');
const kinds = (l: any[]) => l.map(e => e.kind).sort().join(); assert.equal(kinds(sim), 'arrow,falling,item,minecart,tnt,xp');
const b = mk(); b.c.handle({ t: 'load', world: w.dump(), live }); b.c.stop();
assert.equal(kinds(b.c.sim), kinds(sim), 'все на месте');
for (const t of ['carts', 'items', 'tnts', 'falls']) assert.ok(b.sent.some(m => m.t === t), 'показать: ' + t);
const pos = (c: Core) => c.sim.filter(e => e.kind !== 'hook' && !e.removed).map(e => [e.kind, e.x, e.y, e.z, e.vx, e.vy, e.vz]);
for (let i = 0; i < 20; i++) { a.c.level.tick(); b.c.level.tick(); } a.c.stop(); b.c.stop();
assert.deepEqual(pos(b.c), pos(a.c), 'дальше — как будто не выходил');
assert.deepEqual((b.c.sim.find(e => e.kind === 'minecart') as any).cont, cart.cont, 'алмазы в вагонетке');
b.c.handle({ t: 'load', world: w.dump() }); b.c.stop(); assert.equal(b.c.sim.length, 0, 'другой мир — пусто');
// весь мир Minecraft: куска нет — вагонетка ждёт, пришёл — на рельсах, выгрузили — снова ждёт
const s = mk(), one = sim.filter((e: any) => e.kind === 'minecart'), d = w.dump(), k = ck(0, 0);
s.c.handle({ t: 'load', world: new World().dump(), live: { ...live, sim: one }, stream: true }); s.c.stop(); assert.equal(s.c.sim.length, 0); assert.equal(s.dump().sim.length, 1, 'ждёт — но сохраняется');
s.c.handle({ t: 'chunk', pal: d.pal, data: d.c[0] }); s.c.stop(); assert.equal(s.c.sim.length, 1); for (let i = 0; i < 5; i++) s.c.level.tick(); s.c.stop(); assert.ok(s.c.sim[0].y > 1, 'на рельсах');
s.c.handle({ t: 'drop', k }); s.c.stop(); assert.equal(s.c.sim.length, 0); assert.equal(s.dump().sim.length, 1);
// редстоун по кругу (два повторителя и провод, как у пользователя), факел-часы, поршень в пути, вода: в любой момент вышел и зашёл — дальше тик в тик
const M = (s: string) => 'minecraft:' + s, wire = M('redstone_wire[east=none,north=none,power=0,south=none,west=none]'), rep = (f: string) => M(`repeater[delay=2,facing=${f},locked=false,powered=false]`);
const r = mk(), rw = new World(); for (let x = -2; x < 14; x++) for (let z = -2; z < 6; z++) rw.set(`${x},0,${z}`, M('stone'));
r.c.handle({ t: 'load', world: rw.dump() }); r.c.stop();
r.c.handle({ t: 'edit', cells: [['0,1,0', wire], ['0,1,1', wire], ['2,1,0', wire], ['2,1,1', wire], ['3,1,0', wire], ['1,1,0', rep('west')], ['1,1,1', rep('east')], ['4,1,0', M('sticky_piston[extended=false,facing=up]')], ['4,2,0', M('stone')],
  ['10,3,3', M('water[level=0]')]] } as any); r.c.stop();
r.c.handle({ t: 'edit', cells: [['0,1,-1', M('redstone_block')]] } as any); for (let i = 0; i < 2; i++) r.c.level.tick(); r.c.handle({ t: 'edit', cells: [['0,1,-1', null]] } as any); r.c.stop(); // короткий импульс — пошёл по кругу
const all = (c: Core) => [...c.world.keys()].map(k => k + '=' + c.world.get(k)).sort().join('\n');
let flips = 0, was = '';
for (let i = 0; i < 40; i++) {
  const q = mk(); q.c.handle({ t: 'load', world: JSON.parse(JSON.stringify(r.c.world.dump())), live: JSON.parse(JSON.stringify(r.dump())) }); q.c.stop();
  const ahead = mk(); ahead.c.handle({ t: 'load', world: r.c.world.dump(), live: r.dump() }); ahead.c.stop();
  r.c.level.tick(); r.c.stop(); const now = r.c.world.get('1,1,0')!; if (now !== was) flips++; was = now;
  q.c.level.tick(); q.c.stop(); assert.equal(all(q.c), all(r.c), 'следующий тик тот же, выход на тике ' + i);
  if (i === 20) { for (let n = 0; n < 60; n++) ahead.c.level.tick(); const s = new Set<string>(); for (let n = 0; n < 40; n++) { ahead.c.level.tick(); s.add(ahead.c.world.get('1,1,0')!); } ahead.c.stop(); assert.equal(s.size, 2, 'крутится и дальше'); }
}
assert.ok(flips > 4, 'сигнал ходит по кругу: ' + flips);
console.log('keep-ents ok');
{ // приручённый попугай садится на плечо, в сохранении остаётся, в воде слетает
  const f = new World(); for (let x = 0; x < 9; x++) for (let z = 0; z < 9; z++) f.set(`${x},0,${z}`, 'minecraft:stone');
  const p = mk(), me = (g: object) => p.c.handle({ t: 'player', box: [4.2, 1, 4.2, 4.8, 2.8, 4.8], guard: { inv: true, eye: 1.62, ...g } }); p.c.handle({ t: 'load', world: f.dump() }); p.c.stop();
  me({ perch: true }); p.c.handle({ t: 'egg', type: 'parrot', k: '4,0,4', d: [0, 1, 0] }); const bird = p.c.sim[0] as any; bird.tame = true;
  for (let i = 0; i < 400 && p.c.sim.length; i++) { bird.x = 4.5; bird.z = 4.5; bird.y = 1; p.c.level.tick(); } p.c.stop();
  assert.equal(p.c.sim.length, 0, 'сел'); assert.equal(p.dump().sim.length, 1, 'в сохранении есть');
  for (let i = 0; i < 25; i++) p.c.level.tick(); me({ shed: true }); p.c.stop(); assert.equal(p.c.sim.length, 1, 'слетел');
}
