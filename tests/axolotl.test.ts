// Аксолотль: то, чего нет в сценах mob-axolotl* (запись игры): ведро с окрасом и возрастом, благодарность игроку, притворился — враг теряет, сохнет на суше
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';
import { mindOf } from '../src/core/entity/ai/mind.ts';

function make(water = true) {
  const sent: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => sent.push(m)), w = new World();
  for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) { const edge = Math.max(Math.abs(x), Math.abs(z)) === 9; w.set(`${x},10,${z}`, 'minecraft:stone'); for (let y = 11; y <= 16; y++) if (edge || water) w.set(`${x},${y},${z}`, edge ? 'minecraft:glass' : 'minecraft:water[level=0]'); }
  c.handle({ t: 'load', world: w.dump(), bes: [] }); c.stop(); c.handle({ t: 'player', box: [-.3, 17, -.3, .3, 18.8, .3], guard: { inv: false, diff: 2, eye: 1.62, hold: [], look: [0, 0] } }); c.stop(); return { c, sent };
}
const run = (c: Core, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { c.tick(1); c.stop(); each?.(); } };
{ const { c, sent } = make(), e = c.mobs.spawn('axolotl', 2, 13, 2)!; e.skin = 'blue'; c.mobs.setAge(e, -5000); e.hp = 5; c.handle({ t: 'mobUse', id: e.id, item: 'water_bucket' }); c.stop(); assert.ok(e.removed); assert.deepEqual(sent.find(m => m.t === 'mobUsed').fish, ['axolotl', 'blue', -5000, 5]);
{ const { c } = make(); c.handle({ t: 'egg', type: 'axolotl', k: '4,12,4', d: [0, 1, 0], skin: 'blue', age: -5000, hp: 5 }); c.stop(); const e = c.sim.find(e => (e as any).type === 'axolotl') as any; assert.deepEqual([e.skin, e.age, e.hp], ['blue', -5000, 5]); } // выпустил: тот же окрас, возраст и здоровье
  c.handle({ t: 'egg', type: 'axolotl', k: '3,12,3', d: [0, 1, 0], skin: 'blue', age: -5000 }); c.stop(); const n = c.sim.find(e => e.kind === 'mob') as any; assert.equal(n.skin, 'blue'); assert.ok(n.age < 0 && n.wide < .2); }
{ const { c, sent } = make(), e = c.mobs.spawn('axolotl', 2, 13, 2)!, cod = c.mobs.spawn('cod', 5, 13, 2)!; let hit = false; run(c, 400, () => { if (!hit && cod.hp < 3) { hit = true; cod.cd = 0; c.mobs.hurt(cod, 10, { player: true, dir: [0, 1] }); } }); // добил игрок
  assert.ok(hit, 'охотится'); assert.ok(sent.some(m => m.t === 'effect' && m.id === 'regeneration' && m.ticks === 100), 'восстановление игроку'); assert.ok(mindOf(c.mobs.brain(e)).has('sated'), 'сыт'); }
{ const { c } = make(), e = c.mobs.spawn('axolotl', 2, 13, 2)!, d = c.mobs.spawn('drowned', 7, 12, 7)!; run(c, 2); let limp = 0; run(c, 1200, () => { if (e.hp < 14 && !e.limp && e.hp > 0) e.hp = 14; if (e.limp) { limp++; assert.equal(c.mobs.brain(d).enemy()?.id === e.id, false); } }); assert.ok(limp > 100, 'притворялся ' + limp); }
{ const { c } = make(false), e = c.mobs.spawn('axolotl', 2, 11, 2)!; run(c, 1); e.air = 20; run(c, 60); assert.ok(e.hp < 14, 'сохнет'); }
console.log('axolotl ok');
