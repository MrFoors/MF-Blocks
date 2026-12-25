// Мешок жителя: подобрал — помнит после перезахода; убитый ничего не роняет, как в игре
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import type { Mob } from '../src/core/entity/mob.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';

const mk = () => { const sent: any[] = [], c = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map() }, m => sent.push(m)); return { c, dump: () => { c.handle({ t: 'liveDump' }); return JSON.parse(JSON.stringify(sent.pop().live)); } }; };
const bag = (c: Core) => ((c.sim.find(e => (e as Mob).type === 'villager') as Mob).pack ?? []).map(s => s.id + ':' + s.count).join();

test('мешок переживает перезаход', () => {
  const w = new World(); for (let x = -6; x < 7; x++) for (let z = -6; z < 7; z++) w.set(`${x},0,${z}`, 'minecraft:stone');
  const a = mk(); a.c.handle({ t: 'load', world: w.dump() }); a.c.stop(); a.c.mobs.born('villager', .5, 1, .5); a.c.items.spawn(.5, 1, .5, { id: 'minecraft:bread', count: 5 }, [0, 0, 0]); a.c.items.spawn(.5, 1, .5, { id: 'minecraft:stone', count: 2 }, [0, 0, 0]);
  for (let i = 0; i < 3; i++) a.c.level.tick(); a.c.stop(); assert.equal(bag(a.c), 'minecraft:bread:5');
  const b = mk(); b.c.handle({ t: 'load', world: w.dump(), live: a.dump() }); b.c.stop(); assert.equal(bag(b.c), 'minecraft:bread:5');
  const v = b.c.sim.find(e => (e as Mob).type === 'villager') as Mob; b.c.mobs.hurt(v, 100, {} as any); for (let i = 0; i < 30; i++) b.c.level.tick(); b.c.stop();
  assert.equal(b.c.sim.filter(e => e.kind === 'item').map(e => (e as any).item.id).join(), 'minecraft:stone');
});

test('добыча выключена — фермер всё равно с урожаем и сажает снова', () => {
  const w = new World(), M = (s: string) => 'minecraft:' + s; for (let x = -3; x < 4; x++) for (let z = -3; z < 4; z++) { const edge = Math.max(Math.abs(x), Math.abs(z)) === 3; w.set(`${x},0,${z}`, M(edge ? 'stone' : 'farmland[moisture=7]')); if (edge) { w.set(`${x},1,${z}`, M('stone')); w.set(`${x},2,${z}`, M('stone')); } else if (z) w.set(`${x},1,${z}`, M('carrots[age=7]')); }
  w.set('0,0,0', M('stone')); w.set('0,1,0', M('composter[level=0]')); const a = mk(); a.c.handle({ t: 'load', world: w.dump() }); a.c.handle({ t: 'rules', rules: { ...a.c.rules, drops: false, grow: 0 } } as any); a.c.stop(); a.c.day.run = false; a.c.day.t = 3000; a.c.mobs.born('villager', 1.5, 1, .5);
  for (let i = 0; i < 6000; i++) a.c.level.tick(); a.c.stop(); const n = (s: string) => [...a.c.world.keys()].filter(k => a.c.world.get(k)?.startsWith(M(s))).length;
  assert.ok(n('carrots[age=0]') > 0, 'посадил снова'); assert.match(bag(a.c), /carrot/);
});
