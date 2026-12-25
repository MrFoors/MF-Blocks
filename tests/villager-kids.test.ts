// Дети жителей без записи игры: новая постройка — кровати ищутся заново, брони прошлого мира не мешают
import test from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import type { Mob } from '../src/core/entity/mob.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';

const M = (s: string) => 'minecraft:' + s;
/** загон 9×9 с тремя кроватями; z — у какой стены */
function pen(z: number) {
  const w = new World(); for (let x = -5; x < 6; x++) for (let y = -5; y < 6; y++) { w.set(`${x},0,${y}`, M('stone')); if (Math.max(Math.abs(x), Math.abs(y)) === 5) for (const h of [1, 2]) w.set(`${x},${h},${y}`, M('stone_bricks')); }
  for (const x of [-4, -2, 0]) for (const [d, p] of [[0, 'foot'], [1, 'head']] as const) w.set(`${x},1,${z + d}`, M(`red_bed[facing=south,occupied=false,part=${p}]`)); return w.dump();
}
test('две сытые пары подряд в разных постройках: ребёнок есть и там, и там', () => {
  const c = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map() }, () => { }), folk = () => c.sim.filter(e => (e as Mob).type === 'villager') as Mob[];
  for (const z of [-4, 2]) {
    c.handle({ t: 'load', world: pen(z) }); c.stop(); c.mobs.born('villager', 1.5, 1, .5); c.mobs.born('villager', 3.5, 1, .5); for (const e of folk()) e.pack = [{ Slot: 0, id: M('bread'), count: 3 }];
    for (let t = 0; t < 3000 && folk().length < 3; t++) c.level.tick();
    assert.equal(folk().length, 3, 'родился ребёнок'); const kid = folk().find(e => e.age < 0)!; assert.equal(kid.mem!.home[2], z + 1, 'кровать — из этой постройки');
  }
  c.stop();
});
