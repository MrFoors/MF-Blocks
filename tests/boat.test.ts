// Лодки (core/entity/vehicle/boat.ts): плавание, езда, пассажиры, сундук, поломка. Точное движение — в сценах boat-*
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, surface } from '../src/core/entity/vehicle/boat.ts';
import { makeEnv } from '../src/server/env.ts';
import { Core } from '../src/server/core.ts';

const all: Core[] = []; test.after(() => { for (const c of all) c.stop(); });
/** пруд 15×15 глубиной 2, вода — до y = 3 (верх 2.89); берег — x ≥ 15 */
function setup() {
  const sent: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => { sent.push(m); }), cells: [string, string][] = [];
  for (let x = -1; x <= 20; x++) for (let z = -1; z <= 15; z++) for (let y = 0; y < 3; y++) cells.push([`${x},${y},${z}`, x < 0 || x > 14 || z < 0 || z > 14 || !y ? 'minecraft:stone' : 'minecraft:water[level=0]']);
  c.handle({ t: 'edit', cells }); all.push(c); const w = c.mobs as any; w.ghost = true; (c as any).guard = { inv: false, eye: 1.62 }; (c as any).rules.drops = true;
  return { c, w, sent, tick: (n: number) => { for (let i = 0; i < n; i++) (c as any).tickEnts(); }, items: () => c.sim.filter(o => o.kind === 'item').map(o => (o as any).item.id.slice(10) + ':' + (o as any).item.count).sort().join(' ') };
}
test('плавает, вперёд — туда, куда нос; вылез на берег', () => {
  const { c, w, tick, sent } = setup(), e = launch(w, 'oak_boat', 7.5, 2.9, 3.5, 0)!; tick(40); assert.ok(e.y > 2.2 && e.y < 2.9, 'на воде ' + e.y); assert.equal(launch(w, 'oak_boat', 7.5, 2.6, 3.5, 0), null, 'место занято');
  c.handle({ t: 'ride', id: e.id, yaw: 0 }); assert.ok(e.rider); c.handle({ t: 'rideInput', fwd: 1, side: 0, yaw: 0 }); tick(20); assert.ok(e.z > 6 && Math.abs(e.x - 7.5) < 1e-6, String(e.z));
  c.handle({ t: 'rideInput', fwd: 0, side: -1, yaw: 0 }); tick(5); assert.ok(e.rot > 5, 'направо'); (c as any).player = [7, 2, 7, 7.6, 3.8, 7.6]; c.handle({ t: 'dismount' }); assert.equal(e.rider, undefined); assert.ok(sent.some(m => m.t === 'teleport'));
});
test('сажает двоих, третий не лезет; сломали — слезли, предмет выпал', () => {
  const { w, tick, items } = setup(), e = launch(w, 'bamboo_raft', 17.5, 3, 7.5, 0)!, l = [0, 1, 2].map(i => w.spawn('villager', 17.2 + i * .3, 3, 7.5, 0)); tick(5); assert.equal(e.crew!.length, 2); assert.equal(l.filter(p => p.aboard === e.id).length, 2);
  const p = l.find(p => p.aboard === e.id)!; assert.ok(Math.abs(p.y - e.y - .5) < 1e-6, 'сидит на плоту'); w.hurt(e, 1, { player: true }); assert.equal(e.removed, false); w.hurt(e, 4, { player: true }); assert.equal(e.removed, true); assert.equal(items(), 'bamboo_raft:1'); tick(2); assert.ok(l.every(p => p.aboard === undefined));
});
test('с сундуком: окно по номеру, груз выпадает и у творческого', () => {
  const { c, w, items } = setup(), e = launch(w, 'oak_chest_boat', 17.5, 3, 7.5, 0)!; e.cont = { Items: [{ Slot: 0, id: 'minecraft:stone', count: 5 }] } as any; assert.equal((c as any).cartOf('cart:' + e.id), e); w.remove(e); assert.equal(items(), 'stone:5');
});
test('луч останавливается на воде', () => { const { c } = setup(), p = surface((x, y, z) => c.world.at(x, y, z), [7.5, 4.5, 7.5], [0, -1, 0], 5)!; assert.ok(Math.abs(p[1] - 2.8888889) < 1e-5, String(p)); assert.equal(surface((x, y, z) => c.world.at(x, y, z), [17.5, 4.5, 7.5], [0, -1, 0], 5), null); });
test('стрела седока не бьёт свою лодку, чужую — бьёт', () => {
  const { c, w, tick } = setup(), e = launch(w, 'oak_boat', 17.5, 3, 7.5, 0)!, s = w.spawn('villager', 17.5, 3, 7.5, 0); tick(3); assert.equal(s.aboard, e.id);
  const hit = (own?: number) => (c.xp as any).targets({ kind: 'arrow', x: 17.5, y: 3.1, z: 7.5, vx: 0, vy: 0, vz: .5, wide: .25, tall: .5, own }).some((o: any) => o === e);
  assert.equal(hit(s.id), false); assert.equal(hit(), true);
});
