// Житель (5е): то, чего нет в сценах mob-villager-* (они сверяют ходьбу, работу, сон и страх с игрой тик в тик): одежда по биому, места, сохранение, игрок
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { World } from '../src/core/world/world.ts';
import { mindOf } from '../src/core/entity/ai/mind.ts';

const BED = (part: string) => `minecraft:red_bed[facing=south,occupied=false,part=${part}]`;
const set = (cells: [string, string][] = [], live?: any) => {
  const sent: any[] = [], c = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: Math.random }, m => sent.push(m)), w = new World();
  for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); for (const [k, s] of cells) w.set(k, s); c.handle({ t: 'load', world: w.dump(), live }); c.stop();
  const run = (n: number, ok = () => false) => { for (let i = 0; i < n && !ok(); i++) { c.stop(); c.tick(1); } c.stop(); }, folk = () => c.sim.filter((e: any) => e.type === 'villager') as any[], mind = (e: any) => mindOf(c.mobs.brain(e));
  return { c, sent, run, folk, mind, at: (k: string) => c.world.get(k) ?? '', put: (k: string, s: string | null) => { c.handle({ t: 'edit', cells: [[k, s]] }); c.stop(); } };
};
const far = (e: any, x: number, z: number) => Math.hypot(e.x - x, e.z - z);
// яйцо: одежда — по биому; ребёнок из яйца по взрослому; ростом меньше
{ const { c, folk, sent } = set(); c.handle({ t: 'edit', cells: [['v:1,0,1', 'desert']] }); c.handle({ t: 'egg', type: 'villager', k: '4,0,4', d: [0, 1, 0] }); c.handle({ t: 'egg', type: 'villager', k: '12,0,4', d: [0, 1, 0] }); c.stop();
  assert.deepEqual(folk().map(e => e.vil.type), ['desert', 'plains']); assert.equal(c.mobs.use(folk()[0], 'villager_spawn_egg'), 'egg'); const kid = folk()[2]; assert.ok(kid.age < 0 && kid.tall < 1 && kid.vil.job === 'none');
  assert.equal(c.mobs.use(folk()[0], ''), 'sit'); assert.ok(folk()[0].vil.no > 0, 'качает головой'); c.flushNow(); assert.ok(sent.filter(m => m.t === 'mobs').flatMap(m => m.set).some((v: any) => v[13] === 'desert:none:1:' && v[14] & 4096)); }
// одно место — одному; умер или убран — место свободно
{ const { c, run, folk } = set([['3,1,3', 'minecraft:lectern[facing=north,has_book=false,powered=false]']]); c.mobs.clock = 3000; const a = c.mobs.spawn('villager', .5, 1, .5)!, b = c.mobs.spawn('villager', -3.5, 1, .5)!;
  run(400, () => folk().some(e => e.vil?.job === 'librarian')); const [w, l] = a.vil!.job === 'librarian' ? [a, b] : [b, a]; assert.equal(w.vil!.job, 'librarian'); run(100); assert.equal(l.vil!.job, 'none'); assert.equal(l.mem?.job, undefined);
  c.handle({ t: 'mobHit', id: w.id, dmg: 0, creative: true }); c.stop(); run(600, () => l.vil?.job === 'librarian'); assert.equal(l.vil!.job, 'librarian', 'место освободилось'); }
// спит в своей кровати; удар будит; кровать сломали — встал; опытный без места профессию не теряет
{ const { c, run, mind, at, put } = set([['3,1,3', BED('foot')], ['3,1,4', BED('head')], ['-6,1,0', 'minecraft:loom[facing=north]']]); c.mobs.clock = 14000; const e = c.mobs.spawn('villager', .5, 1, .5)!; run(400, () => !!e.bed);
  assert.deepEqual(e.bed, [3, 1, 4]); assert.ok(/occupied=true/.test(at('3,1,3')) && /occupied=true/.test(at('3,1,4'))); assert.ok(e.tall! < .3 && Math.abs(e.y - 1.5625) < .2); c.mobs.hurt(e, 1, { player: true, by: -1, dir: [1, 0] }); assert.ok(!e.bed && e.tall! > 1.9 && /occupied=false/.test(at('3,1,3')));
  run(900, () => !!e.bed); assert.ok(e.bed, 'лёг снова'); put('3,1,4', null); run(3); assert.ok(!e.bed); assert.equal(mind(e).get('home'), undefined);
  c.mobs.clock = 3000; run(600, () => e.vil?.job === 'shepherd'); assert.equal(e.vil!.job, 'shepherd'); e.vil!.xp = 5; put('-6,1,0', null); run(60); assert.equal(e.vil!.job, 'shepherd'); e.vil!.xp = 0; run(5); assert.equal(e.vil!.job, 'none'); }
// перезаход: профессия, одежда и места остаются, чужое место не занято дважды
{ const s = set([['3,1,3', 'minecraft:barrel[facing=up,open=false]']]); s.c.mobs.clock = 3000; const e = s.c.mobs.spawn('villager', .5, 1, .5)!; s.run(400, () => e.vil?.job === 'fisherman'); e.vil!.type = 'snow'; s.c.handle({ t: 'liveDump' }); const live = JSON.parse(JSON.stringify(s.sent.pop().live)), d = set([['3,1,3', 'minecraft:barrel[facing=up,open=false]']], live); d.c.mobs.clock = 3000; d.run(50);
  const q = d.folk()[0]; assert.deepEqual([q.vil.type, q.vil.job, q.mem.job], ['snow', 'fisherman', [3, 1, 3]]); const o = d.c.mobs.spawn('villager', 1.5, 1, 5.5)!; d.run(200); assert.equal(o.vil!.job, 'none'); }
// видит игрока — смотрит на него; зомби убивает жителя
{ const { c, run, mind } = set(); c.mobs.clock = 5000; c.handle({ t: 'player', box: [2.7, 1, .2, 3.3, 2.8, .8], guard: { inv: false, diff: 2, eye: 1.62, hold: [] } }); const e = c.mobs.spawn('villager', .5, 1, .5)!; let saw = false; run(400, () => saw ||= mind(e)?.get('look')?.who?.kind === 'player'); assert.ok(saw, 'смотрит на игрока'); }
{ const { c, run } = set(); c.rules.night = true; const e = c.mobs.spawn('villager', .5, 1, .5)!, z = c.mobs.spawn('zombie', 2.5, 1, .5)!; for (let x = -1; x <= 3; x++) for (let k = -1; k <= 1; k++) for (const y of [1, 2]) if (x < 0 || x > 2 || k) c.world.set(`${x},${y},${k}`, 'minecraft:stone'); // тупик 3×1 run(600, () => e.removed); assert.ok(e.removed, 'зомби догнал'); assert.ok(z.hp > 0 && far(z, .5, .5) < 6); assert.ok(!c.sim.some(o => o.kind === 'item' || o.kind === 'xp'), 'добычи и опыта с жителя нет'); }
console.log('villagers ok');
