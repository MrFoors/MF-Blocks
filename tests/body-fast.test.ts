// Физика мобов на Rust (body.rs) и прежний код (move, close) дают один и тот же мир: тесный загон со ступеньками, заборами и плитами
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { bodyFast, useBody } from '../src/core/entity/bodyFast.ts'; import { collisionOf } from '../src/core/world/collision.ts'; import { World } from '../src/core/world/world.ts'; import { Core } from '../src/server/core.ts';
const run = () => { let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, own = Math.random; Math.random = rnd;
  const w = new World(), M = 'minecraft:', odd = [M + 'oak_slab[type=bottom,waterlogged=false]', M + 'oak_fence[east=false,north=false,south=false,waterlogged=false,west=false]', M + 'stone', M + 'water[level=0]', M + 'oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]'];
  for (let x = -9; x < 9; x++) for (let z = -9; z < 9; z++) { for (let y = 0; y < 4; y++) w.set(`${x},${y},${z}`, M + 'stone'); if (Math.max(Math.abs(x + .5), Math.abs(z + .5)) > 8) for (let y = 4; y < 7; y++) w.set(`${x},${y},${z}`, M + 'stone'); else if ((x * 7 + z * 13) % 11 === 0) w.set(`${x},4,${z}`, odd[Math.abs(x + z) % 5]); }
  const c = new Core({ boxes: (q: string) => collisionOf(q) ?? null, full: () => true, variants: () => new Map(), random: rnd } as any, () => {}); c.handle({ t: 'load', world: w.dump() } as any); c.stop();
  ['cow', 'chicken', 'zombie', 'spider', 'rabbit', 'horse', 'iron_golem', 'slime', 'shulker'].forEach((t, k) => { for (let i = 0; i < 12; i++) c.mobs.spawn(t, (i * 5 + k * 3) % 14 - 7 + .5, 5.5, (i * 3 + k * 5) % 14 - 7 + .5, i * 20); });
  c.handle({ t: 'player', box: [-.3, 4, -.3, .3, 5.8, .3], guard: { inv: true, eye: 1.62 } } as any); c.stop(); for (let i = 0; i < 200; i++) c.tick(1); Math.random = own;
  return (c as any).sim.map((e: any) => [e.kind, e.x, e.y, e.z, e.vx, e.vy, e.vz, e.onGround, e.hp, e.support].join()); };
test('стадо: модуль и прежний код — одно и то же', () => { assert.ok(bodyFast(), 'модуль запустился'); const fast = run(), r = useBody(null); try { assert.deepEqual(fast, run()); } finally { useBody(r); } assert.ok(fast.length > 60); });
