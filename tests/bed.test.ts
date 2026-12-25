// Сон: ночь проходит за 100 тиков, якорь и кровать в Незере, возрождение, житель в кровати. Места и сообщения — сцена bed-anchor
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

const BED = (k: string, s = 'red', o = false): [string, string][] => { const [x, y, z] = k.split(',').map(Number); return [[k, `minecraft:${s}_bed[facing=north,occupied=${o},part=head]`], [`${x},${y},${z + 1}`, `minecraft:${s}_bed[facing=north,occupied=${o},part=foot]`]]; };
function world(cells: [string, string][], biome?: string) {
  const w = new World(); for (let x = -6; x <= 10; x++) for (let z = -6; z <= 10; z++) { w.set(`${x},9,${z}`, 'minecraft:stone'); if (biome) for (let y = 8; y < 16; y++) w.setBiome(`${x >> 2},${y >> 2},${z >> 2}`, 'minecraft:' + biome); } for (const [k, s] of cells) w.set(k, s);
  const got: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => { if (m.t === 'sleep') got.push(m); }); c.handle({ t: 'load', world: w.dump(), bes: [] } as any);
  c.handle({ t: 'player', box: [1.7, 10, .2, 2.3, 11.8, .8], guard: { inv: false, diff: 2, eye: 1.62, look: [0, 0] } } as any); c.stop(); return { c, got, whats: () => got.splice(0).map(e => e.what === 'say' ? e.key.split('.').pop() : e.what), tick: (n: number) => { for (let i = 0; i < n; i++) c.tick(1); c.stop(); } };
}
const go = (c: Core, a: any) => { c.handle({ t: 'sleep', ...a }); c.stop(); };

test('ночь проходит за 100 тиков; ранний подъём часы не трогает', () => {
  const { c, whats, tick } = world(BED('0,10,0')); c.day.t = 1000; go(c, { do: 'bed', k: '0,10,1', yaw: 0 }); assert.deepEqual(whats(), ['home', 'no_sleep']);
  c.day.t = 18000; go(c, { do: 'bed', k: '0,10,1', yaw: 0, home: '0,10,0' }); assert.deepEqual(whats(), ['lie']); assert.match(c.world.get('0,10,1')!, /occupied=true/); tick(50); go(c, { do: 'up', yaw: 0 }); assert.deepEqual(whats(), ['up']); assert.equal(c.day.t, 18050); assert.match(c.world.get('0,10,0')!, /occupied=false/);
  go(c, { do: 'bed', k: '0,10,0', yaw: 0, home: '0,10,0' }); whats(); tick(100); assert.deepEqual(whats(), []); tick(1); assert.deepEqual(whats(), ['up']); assert.equal(c.day.t, 24001);
});
test('кровать сломали под спящим — встаёт', () => { const { c, whats, tick } = world(BED('0,10,0')); c.day.t = 18000; go(c, { do: 'bed', k: '0,10,0', yaw: 0 }); whats(); c.handle({ t: 'edit', cells: [['0,10,0', null], ['0,10,1', null]] } as any); tick(1); assert.deepEqual(whats(), ['up']); });
test('монстр рядом', () => { const { c, whats } = world(BED('0,10,0')); c.day.t = 18000; const e = c.mobs.spawn('zombified_piglin', 5, 10, 5, 0)!; go(c, { do: 'bed', k: '0,10,0', yaw: 0 }); assert.deepEqual(whats(), ['home', 'lie']); go(c, { do: 'up', yaw: 0 }); e.removed = true; c.mobs.spawn('creeper', 5, 10, 5, 0); whats(); go(c, { do: 'bed', k: '0,10,0', yaw: 0, home: '0,10,0' }); assert.deepEqual(whats(), ['not_safe']); });
test('житель в кровати встаёт, ложишься вторым нажатием', () => { const { c, whats } = world(BED('0,10,0', 'red', true)); c.day.t = 18000; const v = c.mobs.spawn('villager', .5, 10.7, .5, 0)!; v.bed = [0, 10, 0]; go(c, { do: 'bed', k: '0,10,0', yaw: 0 }); assert.deepEqual(whats(), []); assert.equal(v.bed, undefined); go(c, { do: 'bed', k: '0,10,0', yaw: 0 }); assert.deepEqual(whats(), ['home', 'lie']); });
test('Незер: кровать взрывается, якорь — точка возрождения', () => {
  const { c, got, whats } = world([...BED('0,10,0'), ['6,10,6', 'minecraft:respawn_anchor[charges=1]']], 'nether_wastes'); go(c, { do: 'anchor', k: '6,10,6', item: 'air' }); assert.deepEqual(whats(), ['home']); go(c, { do: 'anchor', k: '6,10,6', item: 'air', home: '6,10,6' }); assert.deepEqual(whats(), []);
  go(c, { do: 'respawn', k: '6,10,6', yaw: 0 }); assert.deepEqual(got.splice(0).map(e => [e.what, e.pos, Math.round(e.yaw) + 0]), [['born', [6.5, 10, 5.5], 0]]); assert.match(c.world.get('6,10,6')!, /charges=0/); go(c, { do: 'respawn', k: '6,10,6', yaw: 0 }); assert.equal(got.splice(0)[0].pos, null);
  go(c, { do: 'bed', k: '0,10,1', yaw: 0 }); assert.deepEqual(whats(), ['blast']); assert.doesNotMatch(c.world.get('0,10,0') ?? '', /bed/); assert.doesNotMatch(c.world.get('0,9,0') ?? '', /stone/);
});
test('возрождение у кровати; сломана — нет', () => { const { c, got } = world(BED('0,10,0')); go(c, { do: 'respawn', k: '0,10,0', yaw: 0 }); assert.ok(got.splice(0)[0].pos); go(c, { do: 'respawn', k: '3,10,3', yaw: 0 }); assert.equal(got[0].pos, null); });
