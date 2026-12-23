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
