// Нюхач: то, чего нет в сценах mob-sniffer* (запись игры): яйцо лопается, на мху — вдвое быстрее, детёныш растёт вдвое дольше
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';

const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => {}), w = new World();
for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) w.set(`${x},10,${z}`, 'minecraft:grass_block[snowy=false]'); w.set('3,10,3', 'minecraft:moss_block');
c.handle({ t: 'load', world: w.dump(), bes: [] }); c.stop(); c.handle({ t: 'edit', cells: [['-3,11,-3', 'minecraft:sniffer_egg[hatch=0]'], ['3,11,3', 'minecraft:sniffer_egg[hatch=0]']] }); c.stop();
const run = (n: number) => { for (let i = 0; i < n; i++) { c.tick(1); c.stop(); } }, pups = () => c.sim.filter(e => (e as any).type === 'sniffer') as any[];
run(4400); assert.match(c.world.get('3,11,3')!, /hatch=1/); assert.match(c.world.get('-3,11,-3')!, /hatch=0/); run(4500); assert.match(c.world.get('3,11,3')!, /hatch=2/); assert.match(c.world.get('-3,11,-3')!, /hatch=1/);
run(4100); assert.equal(c.world.get('3,11,3') ?? null, null, 'лопнуло'); assert.equal(pups().length, 1); assert.ok(pups()[0].age < -46000, 'растёт вдвое дольше');
console.log('sniffer ok');
