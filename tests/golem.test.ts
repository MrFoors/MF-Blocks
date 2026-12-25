// Големы: собранный игроком его не трогает, чужой — отвечает; починка слитком; ножницы; удар подбрасывает
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';

function field() {
  const sent: any[] = [], c = new Core({ boxes: (s: string) => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: Math.random } as any, (m: any) => sent.push(m)), w = new World();
  for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); c.handle({ t: 'load', world: w.dump() } as any); c.stop(); c.rules.night = true;
  const hero = () => { c.handle({ t: 'player', box: [1.7, 1, .2, 2.3, 2.8, .8], guard: { inv: false, diff: 2, eye: 1.62, hold: [''] } } as any); c.stop(); };
  return { c, sent, hero, mobs: () => c.sim.filter(e => e.kind === 'mob') as any[], tick: (n: number) => { for (let i = 0; i < n; i++) { c.tick(1); c.stop(); } }, put: (cells: [string, string][]) => { c.handle({ t: 'edit', cells } as any); c.stop(); } };
}
test('ударил голема: собранный игроком терпит, деревенский — бьёт в ответ', () => {
  for (const made of [true, false]) {
    const { c, sent, hero, tick } = field(), g = c.mobs.spawn('iron_golem', .5, 1, .5)!; if (made) g.made = true; hero(); tick(5); c.mobs.hurt(g, 5, { dir: [1, 0], player: true }); tick(60);
    assert.equal(sent.some(m => m.t === 'hit'), !made, String(made)); c.stop();
  }
});
test('железные блоки и тыква — собранный голем, блоки исчезли; слиток чинит на 25', () => {
  const { c, mobs, put } = field(), iron = 'minecraft:iron_block'; put([['0,1,0', iron], ['0,2,0', iron], ['1,2,0', iron], ['-1,2,0', iron]]); put([['0,3,0', 'minecraft:carved_pumpkin[facing=north]']]);
  const [g] = mobs(); assert.equal(g?.type, 'iron_golem'); assert.ok(g.made); assert.ok(!c.world.get('0,1,0') && !c.world.get('0,3,0')); assert.equal(c.mobs.use(g, 'iron_ingot'), null);
  c.mobs.hurt(g, 60); assert.equal(c.mobs.use(g, 'iron_ingot'), 'fed'); assert.equal(g.hp, 65); c.stop();
});
test('снежный голем: ножницы снимают тыкву один раз, снег белит дёрн', () => {
  const { c, put, tick } = field(); put([['0,0,0', 'minecraft:grass_block[snowy=false]']]); const g = c.mobs.spawn('snow_golem', .5, 1, .5)!; tick(2);
  assert.equal(c.mobs.use(g, 'shears'), 'shear'); assert.equal(c.mobs.use(g, 'shears'), null); assert.equal(c.world.get('0,1,0'), 'minecraft:snow[layers=1]'); assert.equal(c.world.get('0,0,0'), 'minecraft:grass_block[snowy=true]'); c.stop();
});
test('медный голем: топор счищает окись, ножницы срезают мак, пустой рукой — забрать ношу', () => {
  const { c, hero } = field(), g = c.mobs.spawn('copper_golem', .5, 1, .5)!; hero(); g.rust = 2; g.bloom = true; g.grip = { id: 'minecraft:dirt', count: 5 };
  assert.equal(c.mobs.use(g, 'iron_axe'), 'shear'); assert.equal(g.rust, 1); assert.equal(c.mobs.use(g, 'shears'), 'shear'); assert.equal(c.mobs.use(g, 'shears'), null); assert.equal(c.mobs.use(g, ''), 'sit'); assert.equal(g.grip, undefined);
  const got = c.sim.filter(e => e.kind === 'item').map((e: any) => e.item.id + e.item.count).sort(); assert.deepEqual(got, ['minecraft:dirt5', 'minecraft:poppy1']); c.stop();
});
test('медный голем из окисленного блока со временем застывает статуей и роняет ношу; рядом с ним — медный сундук', () => {
  const { c, mobs, put, tick } = field(); put([['0,1,0', 'minecraft:waxed_oxidized_copper']]); put([['0,2,0', 'minecraft:carved_pumpkin[facing=east]']]);
  assert.equal(c.world.get('0,1,0'), 'minecraft:waxed_oxidized_copper_chest[facing=east,type=single,waterlogged=false]'); const [g] = mobs(); assert.equal(g.type, 'copper_golem'); assert.equal(g.rust, 3); g.grip = { id: 'minecraft:stick', count: 2 };
  tick(4000); assert.equal(mobs().length, 0); assert.ok([...c.world.entries()].some(([, s]) => s.startsWith('minecraft:oxidized_copper_golem_statue['))); assert.ok(c.sim.some((e: any) => e.kind === 'item' && e.item.id === 'minecraft:stick')); c.stop();
});
