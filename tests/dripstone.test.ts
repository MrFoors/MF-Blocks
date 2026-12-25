// Сосулька и наковальня падают на игрока (falling.ts, crush): урон, мимо щита; шлем принимает четверть
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guard } from '../src/core/player/gear.ts';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

function drop(top: string, y: number, under?: string) {
  const hits: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), e => { if (e.t === 'hit') hits.push(e); }), w = new World();
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); w.set(`0,${y + 1},0`, 'minecraft:stone'); w.set(`0,${y},0`, top); if (under) w.set(`0,${y - 1},0`, under);
  c.handle({ t: 'load', world: w.dump() }); c.stop(); c.handle({ t: 'player', box: [.2, 1, .2, .8, 2.8, .8], guard: { inv: false, diff: 2, eye: 1.62, hold: [''], look: [180, 0], shield: 180 } } as any);
  c.handle({ t: 'edit', cells: [[`0,${under ? y - 1 : y + 1},0`, null]] }); for (let i = 0; i < 40; i++) { c.tick(1); c.stop(); } return hits.map(h => [h.src, h.dmg, h.blocked]);
}
test('кончик сосульки с 5 блоков — (5 − 1) × 6, щит не спасает', () => assert.deepEqual(drop('minecraft:pointed_dripstone[thickness=tip,vertical_direction=down,waterlogged=false]', 6), [['fallingStalactite', 24, false]]));
test('наковальня с 5 блоков — 4 × 2', () => assert.deepEqual(drop('minecraft:anvil[facing=north]', 6, 'minecraft:stone'), [['fallingAnvil', 8, false]]));
test('шлем: урон × 0,75', () => { const bag = Array(41).fill(null); assert.equal(guard([...bag], 'fallingAnvil', 8).dmg, 8); bag[39] = { id: 'minecraft:carved_pumpkin', count: 1 }; assert.equal(guard(bag, 'fallingAnvil', 8).dmg, 6); });
