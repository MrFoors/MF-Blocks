// Мобы, предметы и вагонетки через портал Незера: ушли из одного мира, дождались игрока в другом
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';
import { shapeAt, cells, PORTAL } from '../src/core/world/portal.ts';
const made = (dim: string, live: any, axis: 'x' | 'z' | null) => {
  const w = new World(), sent: any[] = []; for (let x = -20; x < 21; x++) for (let z = -20; z < 21; z++) w.set(`${x},59,${z}`, 'minecraft:stone');
  if (axis) { for (let a = -1; a < 3; a++) for (let h = 59; h < 64; h++) if (a < 0 || a > 1 || h < 60 || h > 62) w.set(axis === 'x' ? `${a},${h},0` : `0,${h},${a}`, 'minecraft:obsidian'); const s = shapeAt((x, y, z) => w.at(x, y, z), [0, 60, 0], axis)!; for (const c of cells(s)) w.set(c.join(), PORTAL(axis)); }
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => sent.push(m)) as any; c.handle({ t: 'load', world: w.dump(), bes: [], live, dim }); c.stop(); c.passage.load(true, live); all.push(c); return { c, sent };
};
const all: any[] = []; after(() => all.forEach(c => c.stop())); // часы ядра держат процесс
const ticks = (c: any, n: number) => { for (let i = 0; i < n; i++) c.level.onEntities(), c.level.time++; };
test('предмет, моб с седоком и вагонетка: туда и на той стороне', () => {
  const { c, sent } = made('overworld', undefined, 'x');
  c.items.spawn(.5, 60.2, 1, { id: 'minecraft:stick', count: 3 }, [0, 0, -.2]); c.carts.spawn(1.5, 60, .5, 'chest_minecart'); const cow = c.mobs.spawn('chicken', 1, 60, .5, 0), rider = c.mobs.spawn('zombie', 1, 60, .5, 0); c.mobs.mount(rider, cow);
  const far = c.mobs.spawn('cow', 10, 60, 10, 0); ticks(c, 12);
  assert.deepEqual(c.sim.map((e: any) => e.type ?? e.kind), ['cow'], 'остался только дальний'); assert.equal(far.removed, false); assert.equal(c.passage.gone.length, 3); assert.ok(c.passage.gone.every((g: any) => g.to === 'the_nether' && g.at[0] === 0 && g.at[2] === 0));
  // запись и чужой мир без портала: сперва вопрос страницы, нет ли его в записях, потом — новый
  const gone = JSON.parse(JSON.stringify(c.passage.save())).gone, { c: n, sent: s2 } = made('the_nether', { sim: [], guests: gone }, null); void sent; n.player = [14.7, 60, 14.7, 15.3, 61.8, 15.3];
  ticks(n, 21); assert.equal(s2.filter(m => m.t === 'askGate').length, 1); n.handle({ t: 'gate' }); ticks(n, 45); const again = s2.filter(m => m.t === 'askGate').length; for (let i = 0; i < 3 && n.passage.guests.length; i++) { n.handle({ t: 'gate' }); ticks(n, 21); }
  assert.ok(again >= 1); assert.equal(n.passage.guests.length, 0); assert.equal(n.passage.gone.length, 0, 'обратно сразу не уходят');
  assert.deepEqual(n.sim.map((e: any) => e.type ?? e.kind).sort(), ['chest_minecart', 'chicken', 'item', 'zombie']); const a = n.sim.find((e: any) => e.type === 'chicken'), b = n.sim.find((e: any) => e.type === 'zombie'); assert.equal(b.aboard, a.id, 'седок остался верхом');
  const gates = [...n.world.keys()].filter((k: string) => n.world.get(k)?.startsWith('minecraft:nether_portal')); assert.equal(gates.length, 6, 'портал один на всех');
});
test('портал повёрнут — скорость и взгляд тоже; верхом — вместе с игроком', () => {
  const { c, sent } = made('the_nether', undefined, 'x'); const h = c.mobs.spawn('horse', 1, 60, .6, 30); h.rider = { fwd: 0, side: 0, yaw: 30, pitch: 0 }; h.vx = .1; ticks(c, 2);
  const call = sent.find(m => m.t === 'carried'); assert.ok(call && call.to === 'overworld'); const { c: o, sent: s } = made('overworld', { sim: [], guests: c.passage.save().gone }, 'z'); const was = o.passage.guests[0].ents[0];
  o.handle({ t: 'arrive', at: call.at, axis: call.axis, gate: [0, 60, 0] }); const got = s.find(m => m.t === 'arrived'), e = o.sim.find((q: any) => q.type === 'horse'); assert.equal(got.steed, e.id); assert.ok(e.rider); assert.equal(e.rot, was.rot + 90); assert.equal(e.vx, -was.vz); assert.equal(e.vz, was.vx); assert.ok(Math.abs(e.x - .5) < 1 && e.y >= 60);
});
test('жемчуг улетел в портал: зовёт хозяина, долетает на той стороне и переносит его туда', () => {
  const { c, sent } = made('overworld', undefined, 'x'); c.handle({ t: 'throw', what: 'ender_pearl', pos: [1, 60, 3], eye: 1.62, yaw: 180, pitch: 0, move: [0, 0, 0], onGround: true }); ticks(c, 6);
  const call = sent.find(m => m.t === 'carried'); assert.ok(call?.pearl); assert.equal(call.to, 'the_nether'); assert.ok(!sent.some(m => m.t === 'teleport'));
  const { c: n, sent: s } = made('the_nether', { sim: [], guests: JSON.parse(JSON.stringify(c.passage.save().gone)) }, 'x'); n.player = [.7, 60, .2, 1.3, 61.8, .8];
  n.handle({ t: 'arrive', at: call.at, axis: call.axis, gate: [0, 60, 0] }); assert.equal(s.find(m => m.t === 'arrived').steed, undefined); ticks(n, 60);
  const to = s.find(m => m.t === 'teleport'); assert.ok(to, 'долетел'); assert.ok(to.pos[2] < -2, 'дальше портала, летел в ту же сторону: ' + to.pos); assert.equal(to.dmg, 5); assert.equal(s.filter(m => m.t === 'carried').length, 0);
});
