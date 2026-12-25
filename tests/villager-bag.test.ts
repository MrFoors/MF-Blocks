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
