// Слизень и лавовый куб: делятся, жгутся ли, сколько бьют (в записи игры игрок ненастоящий — касания там нет)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { setSize } from '../src/core/entity/monster/cubemob.ts';

function field(under = 'minecraft:stone') {
  const sent: any[] = [], c = new Core({ boxes: (s: string) => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: Math.random } as any, (m: any) => sent.push(m)), w = new World();
  for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) w.set(`${x},0,${z}`, under); c.handle({ t: 'load', world: w.dump() } as any); c.stop(); c.rules.night = true;
  const cube = (type: string, size: number, x = .5) => { const e = c.mobs.spawn(type, x, 1, .5)!; setSize(e, size, c.mobs.kind(e), c.mobs.brain(e)); return e; };
  return { c, sent, cube, mobs: () => c.sim.filter(e => e.kind === 'mob') as any[], tick: (n: number) => { for (let i = 0; i < n; i++) { c.tick(1); c.stop(); } } };
}
test('большой слизень делится на 2–4 вдвое меньших, маленький — нет', () => {
  const { c, cube, mobs, tick } = field(); c.mobs.hurt(cube('slime', 4), 99); tick(25); const kids = mobs(); assert.ok(kids.length >= 2 && kids.length <= 4); assert.ok(kids.every(e => e.size === 2 && e.hp === 4));
  for (const e of kids) c.mobs.hurt(e, 99); tick(45); for (const e of mobs()) c.mobs.hurt(e, 99); tick(45); assert.equal(mobs().length, 0); c.stop();
});
test('касание ранит: слизень 4 — на 4, маленький не ранит, маленький лавовый куб — на 3', () => {
  for (const [type, size, dmg] of [['slime', 4, 4], ['slime', 1, null], ['magma_cube', 1, 3]] as const) {
    const { c, sent, cube, tick } = field(); cube(type, size); c.handle({ t: 'player', box: [.2, 1, .2, .8, 2.8, .8], guard: { inv: false, diff: 2, eye: 1.62, hold: [''] } } as any); c.stop(); tick(3);
    assert.equal(sent.find(m => m.t === 'hit')?.dmg ?? null, dmg, type + size); c.stop();
  }
});
test('лава: слизень горит, лавовый куб — нет', () => {
  const { cube, tick, mobs } = field('minecraft:lava[level=0]'); cube('slime', 4, -3.5); cube('magma_cube', 4, 3.5); tick(120); assert.deepEqual(mobs().filter(e => e.type === 'magma_cube').map(e => e.hp), [16]); assert.ok(!mobs().some(e => e.type === 'slime' && e.size === 4 && e.hp === 16));
});
