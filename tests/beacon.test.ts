// Маяк: что можно выбрать на каком уровне, файлы, раздача двух эффектов
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fair, lampData, powers } from '../src/core/world/block/entity/beacon.ts';
import { World } from '../src/core/world/world.ts';
import { beOf } from '../src/formats/nbt.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

test('validateEffects', () => {
  assert.deepEqual([fair('speed', undefined, 1), fair('strength', undefined, 2), fair('strength', undefined, 3), fair('regeneration', undefined, 4), fair('speed', 'regeneration', 3), fair('speed', 'regeneration', 4), fair('speed', 'speed', 4), fair('speed', 'haste', 4), fair('poison', undefined, 4), fair(undefined, undefined, 0)],
    [true, false, true, false, false, true, true, false, false, true]);
});
test('файл игры', () => {
  const d = beOf({ id: 'minecraft:beacon', primary_effect: 'minecraft:haste', secondary_effect: 'minecraft:regeneration', Levels: 4 }); assert.deepEqual(d, lampData('haste', 'regeneration')); assert.deepEqual(powers(d), ['haste', 'regeneration']); assert.deepEqual(powers({ primary_effect: 'minecraft:poison' }), [undefined, undefined]);
});
test('раздаёт только тем, кто в радиусе; убрали — луч гаснет', () => {
  const w = new World(); for (let n = 1; n <= 4; n++) for (let x = -n; x <= n; x++) for (let z = -n; z <= n; z++) w.set(`${x},${10 - n},${z}`, 'minecraft:iron_block'); w.set('0,10,0', 'minecraft:beacon'); const got: any[] = [], beams: any[] = [];
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => { if (m.t === 'effect') got.push([m.id, m.ticks, m.amp]); if (m.t === 'fx') beams.push(...m.list.filter((f: any) => f[0] === 'beam')); }); c.handle({ t: 'load', world: w.dump(), bes: [['0,10,0', lampData('haste', 'regeneration')]] }); c.stop();
  const at = (x: number) => { c.handle({ t: 'player', box: [x - .3, 10, .2, x + .3, 11.8, .8], guard: { inv: false, diff: 2, eye: 1.62, hold: [''] } } as any); got.length = 0; for (let i = 0; i < 80; i++) { c.tick(1); c.stop(); } return [...got]; };
  at(0); assert.deepEqual(at(50), [['haste', 340, 0], ['regeneration', 340, 0]]); assert.deepEqual(at(52), []); assert.deepEqual(beams.at(-1), ['beam', 0, 10, 0, 4, 16383998, beams.at(-1)[6]]);
  c.handle({ t: 'edit', cells: [['0,10,0', null]] }); c.stop(); assert.deepEqual(beams.at(-1), ['beam', 0, 10, 0, 0]);
});
