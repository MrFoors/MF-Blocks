// Мир из версии новее: незнакомый моб не роняет загрузку и не пропадает из сохранения
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
const sent: any[] = [], c = new Core({ boxes: () => null, full: () => true, variants: () => new Map() } as any, m => sent.push(m)), w = new World(); w.set('0,0,0', 'minecraft:stone');
const mob = { kind: 'mob', type: 'никто', id: 5, x: .5, y: 1, z: .5, vx: 0, vy: 0, vz: 0 };
c.handle({ t: 'liveDump' } as any); const live = sent.find(m => m.t === 'live').live; sent.length = 0; c.handle({ t: 'load', world: w.dump(), live: { ...live, sim: [mob] } } as any); c.tick(1); c.stop(); c.handle({ t: 'liveDump' } as any);
assert.equal(c.sim.length, 0); assert.deepEqual(sent.find(m => m.t === 'live').live.sim, [mob]); console.log('ok — незнакомый моб');
