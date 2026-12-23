// Сплетни жителей: что копится, как забывается и что от этого меняется; падение на мягкое
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { add, fade, opinion } from '../src/core/entity/npc/gossip.ts';
import { cost } from '../src/core/entity/npc/trade.ts';
import { fallDamage } from '../src/core/world/landing.ts';

function field() {
  const sent: any[] = [], c = new Core({ boxes: (s: string) => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: Math.random } as any, (m: any) => sent.push(m)), w = new World();
  for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); c.handle({ t: 'load', world: w.dump() } as any); c.stop();
  return { c, sent };
}
test('слава: удары и убийство портят, покупки улучшают, но не без конца; через день слабеет', () => {
  const { c } = field(), v = c.mobs.spawn('villager', .5, 1, .5)!; for (let i = 0; i < 20; i++) add(v, -1, 'trading', 2); assert.equal(opinion(v), 25);
  c.mobs.hurt(v, 1, { player: true }); assert.equal(opinion(v), 0); add(v, -1, 'major_negative', 25); assert.equal(opinion(v), -125);
  const b = c.mobs.brain(v); fade(b); c.level.time += 24000; fade(b); assert.equal(opinion(v), 23 - 5 - 75); assert.equal(JSON.parse(JSON.stringify(v)).vil.gossip[-1].trading, 23); c.stop();
});
test('обидел — в торговле дороже', () => {
  const { c, sent } = field(), v = c.mobs.spawn('villager', .5, 1, .5)!; v.vil = { type: 'plains', job: 'farmer', rank: 1, xp: 1 }; c.handle({ t: 'player', box: [1.7, 1, .2, 2.3, 2.8, .8], guard: { inv: false, diff: 2, eye: 1.62, hold: [''] } } as any); c.stop();
  for (let i = 0; i < 4; i++) { v.cd = 0; c.mobs.hurt(v, 1, { player: true }); } c.mobs.use(v, ''); const d = sent.filter(m => m.t === 'shop').pop().shop.deals[0]; assert.ok(cost(d) > d.a.count); c.stop();
});
test('падение: кровать вдвое, сено — пятая часть, слизь — ничего, сталагмит — больно', () => {
  assert.deepEqual(['stone', 'red_bed[part=head]', 'hay_block[axis=y]', 'slime_block', 'pointed_dripstone[thickness=tip,vertical_direction=up]'].map(s => fallDamage(13, 'minecraft:' + s).dmg), [10, 3, 2, 0, 25]);
});
