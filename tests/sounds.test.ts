// Шаги игрока (Entity.applyMovementEmissionAndPlaySound) и таблица звуков блоков. Проверка: npm test
import assert from 'node:assert/strict';
import { Walker } from '../src/core/player/physics.ts';
import { SOUND_OF, SOUND_TYPES } from '../src/core/world/gen/sounds.ts';

const run = (over: string | null, input: object, ticks = 100) => {
  const w = new Walker((x, y, z) => y === 0 ? [[x - .5, -.5, z - .5, x + .5, .5, z + .5]] : [], (_x, y) => y === 0 ? 'minecraft:oak_planks' : y === 1 ? over : null), got: string[] = [];
  w.floor = false; w.place(0, .5, 0); w.tick({ fwd: 0, side: 0, jump: false, sprint: false } as any); w.onSound = (what, s) => got.push(what + ':' + s.replace(/^minecraft:|\[.*/g, '')); const z0 = w.z;
  for (let i = 0; i < ticks; i++) w.tick({ fwd: 1, side: 0, jump: false, sprint: false, ...input } as any); return { got, dist: Math.abs(w.z - z0) };
};
const a = run(null, {}); assert.ok(a.got.every(s => s === 'step:oak_planks')); assert.equal(a.got.length, Math.floor(a.dist * .6 - 1e-9), 'шаг — на каждую единицу пути × 0.6');
assert.ok(run(null, { sprint: true }).got.length > a.got.length, 'бег — чаще'); assert.equal(run(null, { sneak: true }).got.length, 0, 'крадёшься — тихо');
assert.deepEqual([...new Set(run('minecraft:white_carpet', {}).got)], ['step:white_carpet', 'muffled:oak_planks'], 'ковёр — оба звука'); assert.deepEqual([...new Set(run('minecraft:pink_petals[flower_amount=1]', {}).got)], ['step:pink_petals'], 'лепестки — только они');
const of = (n: string) => SOUND_TYPES[SOUND_OF[n] ?? 0]; assert.equal(of('stone')[2], 'block.stone.break'); assert.equal(of('oak_planks')[3], 'block.wood.step'); assert.equal(of('dirt')[2], 'block.gravel.break');
console.log('sounds ok');
