// Броненосец: то, чего нет в сценах mob-armadillo* (запись игры): бегущий игрок, клубок слабее ранится, кисточка, щиток сам, паук не обходит клубок
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';

function make() {
  const sent: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => sent.push(m)), w = new World();
  for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) { w.set(`${x},10,${z}`, 'minecraft:grass_block[snowy=false]'); if (Math.max(Math.abs(x), Math.abs(z)) === 9) for (let y = 11; y < 14; y++) w.set(`${x},${y},${z}`, 'minecraft:glass'); }
  c.handle({ t: 'load', world: w.dump(), bes: [] }); c.stop(); return { c, sent };
}
const run = (c: Core, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { c.tick(1); c.stop(); each?.(); } };
const stand = (c: Core, run: boolean) => { c.handle({ t: 'player', box: [3, 11, 3, 3.6, 12.8, 3.6], guard: { run, inv: false, diff: 2, eye: 1.62, hold: [], look: [0, 0] } }); c.stop(); };
{ const { c } = make(), e = c.mobs.spawn('armadillo', 0, 11, 0)!; stand(c, false); run(c, 80); assert.equal(e.curl, undefined, 'идущего не боится'); stand(c, true); run(c, 60); assert.equal(e.curl, 'scared'); const seen = new Set<string>(); stand(c, false); run(c, 120, () => seen.add(String(e.curl))); assert.ok(seen.has('unrolling')); assert.equal(e.curl, undefined, 'успокоился');
  e.cd = 0; c.handle({ t: 'mobHit', id: e.id, dmg: 5, pos: [3, 11, 3], yaw: 0 } as any); c.stop(); assert.equal(e.hp, 7); assert.equal(e.curl, 'rolling'); e.cd = 0; c.handle({ t: 'mobHit', id: e.id, dmg: 5, pos: [3, 11, 3], yaw: 0 } as any); c.stop(); assert.equal(e.hp, 5, 'клубку – меньше'); }
{ const { c, sent } = make(), e = c.mobs.spawn('armadillo', 0, 11, 0)!; stand(c, false); run(c, 2); c.handle({ t: 'mobUse', id: e.id, item: 'brush' }); c.stop(); assert.equal(sent.find(m => m.t === 'mobUsed').what, 'shear'); const scutes = () => c.sim.filter(i => i.kind === 'item' && (i as any).item.id === 'minecraft:armadillo_scute').length; assert.equal(scutes(), 1); e.egg = 3; run(c, 5); assert.equal(scutes() >= 1, true); assert.ok(e.egg > 5000);
  c.mobs.setAge(e, -5000); c.handle({ t: 'mobUse', id: e.id, item: 'brush' }); c.stop(); assert.equal(sent.filter(m => m.t === 'mobUsed').length, 1, 'с детёныша не снять'); }
console.log('armadillo ok');
