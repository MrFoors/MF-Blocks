// Мобы, предметы и вагонетки через портал Незера: ушли из одного мира, дождались игрока в другом
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';
import { portal } from '../src/core/structure/endIsland.ts';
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
  o.handle({ t: 'arrive', at: call.at, axis: call.axis, gate: [0, 60, 0] }); const got = s.find(m => m.t === 'arrived'), e = o.sim.find((q: any) => q.type === 'horse'); assert.equal(got.steed, e.id); assert.ok(e.rider); assert.equal(e.rot, was.rot + 90); assert.equal(e.vx + 0, 0 - was.vz); assert.equal(e.vz + 0, was.vx); assert.ok(Math.abs(e.x - .5) < 1 && e.y >= 60);
});
test('жемчуг улетел в портал: зовёт хозяина, долетает на той стороне и переносит его туда', () => {
  const { c, sent } = made('overworld', undefined, 'x'); c.handle({ t: 'throw', what: 'ender_pearl', pos: [1, 60, 3], eye: 1.62, yaw: 180, pitch: 0, move: [0, 0, 0], onGround: true }); ticks(c, 6);
  const call = sent.find(m => m.t === 'carried'); assert.ok(call?.pearl); assert.equal(call.to, 'the_nether'); assert.ok(!sent.some(m => m.t === 'teleport'));
  const { c: n, sent: s } = made('the_nether', { sim: [], guests: JSON.parse(JSON.stringify(c.passage.save().gone)) }, 'x'); n.player = [.7, 60, .2, 1.3, 61.8, .8];
  n.handle({ t: 'arrive', at: call.at, axis: call.axis, gate: [0, 60, 0] }); assert.equal(s.find(m => m.t === 'arrived').steed, undefined); ticks(n, 60);
  const to = s.find(m => m.t === 'teleport'); assert.ok(to, 'долетел'); assert.ok(to.pos[2] < -2, 'дальше портала, летел в ту же сторону: ' + to.pos); assert.equal(to.dmg, 5); assert.equal(s.filter(m => m.t === 'carried').length, 0);
});
test('портал Края: туда — на площадку лицом на запад, оттуда — к началу мира; верхом из Края — только после титров', () => {
  const hole = (dim: string, live?: any) => { const m = made(dim, live, null); for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) m.c.world.set(`${x},60,${z}`, 'minecraft:end_portal'); return m; };
  const { c } = hole('overworld'); c.mobs.spawn('cow', .5, 61, .5, 0); c.items.spawn(.5, 60.8, .5, { id: 'minecraft:stick', count: 1 }, [0, 0, 0]); ticks(c, 20);
  assert.equal(c.sim.length, 0); assert.ok(c.passage.gone.every((g: any) => g.end && g.to === 'the_end' && g.at.join() === '100,50,0'));
  const { c: e } = made('the_end', { sim: [], guests: JSON.parse(JSON.stringify(c.passage.gone)) }, null); e.world.set('99,49,1', 'minecraft:end_stone'); e.passage.greet(); e.passage.greet();
  assert.equal(e.world.get('98,48,-2'), 'minecraft:obsidian'); assert.equal(e.world.get('99,49,1'), undefined, 'лишнее сломано'); const cow = e.sim.find((o: any) => o.type === 'cow'); assert.deepEqual([cow.x, cow.y, cow.z, cow.rot], [100.5, 50, .5, 90]);
  const { c: n } = hole('the_end'); n.handle({ t: 'wild', seed: '1', home: [5, 64, -7] }); const h = n.mobs.spawn('horse', .5, 60.5, .5, 30); h.rider = { fwd: 0, side: 0, yaw: 0, pitch: 0 }; ticks(n, 3); assert.equal(n.sim.length, 1); n.passage.seenEnd = true; ticks(n, 3); assert.equal(n.sim.length, 0); assert.equal(n.passage.gone[0].with, 'ride'); assert.equal(n.passage.gone[0].to, 'overworld');
  const { c: o } = made('overworld', { sim: [], guests: JSON.parse(JSON.stringify(n.passage.gone)) }, null); o.handle({ t: 'wild', seed: '1', home: [5, 64, -7] }); o.passage.greet(); for (let i = 0; i < 11; i++) o.passage.greet(); const back = o.sim[0]; assert.deepEqual([back.type, back.x, back.y, back.z], ['horse', 5.5, 60, -6.5]);
});
test('врата Края: дороги нет — спрашивает страницу, вторые врата встают, моб и игрок проходят, обратно — к первым', () => {
  const { c, sent } = made('the_end', undefined, null); c.ends.start('end', { at: [0, 0, 0], seed: '1', portal: 5, killed: true, before: true, gates: [] });
  const w = c.world; portal([0, 65, 0], (x, y, z, s) => { if (s) w.set(`${x},${y},${z}`, s); else w.delete(`${x},${y},${z}`); }); for (let x = 290; x < 311; x++) for (let z = -10; z < 11; z++) w.set(`${x},50,${z}`, 'minecraft:end_stone');
  c.handle({ t: 'rift', at: [0, 65, 0] }); assert.deepEqual(sent.find(m => m.t === 'rift').ask, [0, 65, 0]); c.handle({ t: 'rift', at: [0, 65, 0], found: { exit: [300, 60, 0], cells: [[300, 52, 5, 'minecraft:end_stone']] } });
  assert.deepEqual(sent.find(m => m.t === 'rift' && m.to).to, [300, 60, 0]); ticks(c, 1); assert.equal(w.get('300,60,0'), 'minecraft:end_gateway'); assert.equal(w.get('300,62,0'), 'minecraft:bedrock'); assert.deepEqual(sent.find(m => m.t === 'rift' && m.pos).pos, [300.5, 53, 5.5]);
  c.player = [14.7, 60, 14.7, 15.3, 61.8, 15.3]; ticks(c, 45); const e = c.mobs.spawn('endermite', .5, 65, .5, 30); ticks(c, 25); assert.ok(Math.abs(e.x - 300) < 1 || c.sim.some((o: any) => o.type === 'endermite' && o.x > 290), 'моб там'); assert.equal(c.rifts.way([300, 60, 0]).join(), '0,65,0');
});
