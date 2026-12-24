// Лягушка и головастик: то, чего нет в сценах mob-frog*, mob-tadpole: жаброцвет по окрасу, икра → головастики, ведро с возрастом, слизь растит
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';
import { frogSkin } from '../src/core/entity/animal/frog.ts';

function make() {
  const sent: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => sent.push(m)), w = new World();
  for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) { w.set(`${x},9,${z}`, 'minecraft:stone'); w.set(`${x},10,${z}`, x < -2 && x > -9 && Math.abs(z) < 9 ? 'minecraft:water[level=0]' : 'minecraft:stone'); if (Math.max(Math.abs(x), Math.abs(z)) === 9) for (let y = 11; y < 15; y++) w.set(`${x},${y},${z}`, 'minecraft:glass'); }
  c.handle({ t: 'load', world: w.dump(), bes: [] }); c.stop(); return { c, sent };
}
const run = (c: Core, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { c.tick(1); c.stop(); each?.(); } }, mobs = (c: Core, t: string) => c.sim.filter(e => e.kind === 'mob' && (e as any).type === t) as any[];
for (const [skin, drop] of [['warm', 'pearlescent_froglight'], ['cold', 'verdant_froglight'], ['temperate', 'ochre_froglight']]) { const { c } = make(), f = c.mobs.spawn('frog', 3, 11, 3)!; f.skin = skin; f.mem = { jumpCd: 2000 }; c.mobs.spawn('magma_cube', 5, 11, 3); let got = ''; run(c, 600, () => { const i = c.sim.find(e => e.kind === 'item') as any; if (i) got ||= i.item.id; }); assert.equal(got, 'minecraft:' + drop); assert.equal(mobs(c, 'magma_cube').length, 0); }
{ const { c } = make(); c.mobs.env.set(-3, 11, 0, 'minecraft:frogspawn'); let n = 0; for (; n < 12100 && c.world.get('-3,11,0'); n++) run(c, 1); assert.ok(n >= 3600 && n <= 12001, 'созрела через ' + n); const l = mobs(c, 'tadpole'); assert.ok(l.length >= 2 && l.length <= 5); }
{ const { c } = make(); c.mobs.env.set(-3, 11, 0, 'minecraft:frogspawn'); c.handle({ t: 'edit', cells: [['-3,10,0', 'minecraft:stone']] }); c.stop(); run(c, 2); assert.equal(c.world.get('-3,11,0'), undefined, 'без воды пропадает'); }
{ const { c, sent } = make(), e = c.mobs.spawn('tadpole', -5, 10.2, 0)!; run(c, 1); c.handle({ t: 'mobUse', id: e.id, item: 'slime_ball' }); c.stop(); assert.ok(e.mem!.age > 2300); const age = e.mem!.age; c.handle({ t: 'mobUse', id: e.id, item: 'water_bucket' }); c.stop(); assert.deepEqual(sent.filter(m => m.t === 'mobUsed').pop().fish, ['tadpole', '', age, 6]);
  c.handle({ t: 'egg', type: 'tadpole', k: '-5,10,0', d: [0, 1, 0], age: 23998 }); c.stop(); run(c, 4); assert.equal(mobs(c, 'tadpole').length, 0); assert.equal(mobs(c, 'frog').length, 1, 'дорос'); run(c, 100); }
assert.deepEqual(['desert', 'grove', 'plains', 'swamp', 'mangrove_swamp'].map(frogSkin), ['warm', 'cold', 'temperate', 'temperate', 'warm']);
console.log('frog ok');
