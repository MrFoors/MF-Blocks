// Наблюдатель: летит сквозь блоки (Player.noPhysics), ядро его не видит (EntitySelector.NO_SPECTATORS), но мир вокруг живёт
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Walker } from '../src/core/player/physics.ts';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';
test('сквозь стену и пол, без опоры; скорость — колесом', () => {
  const go = (ghost: boolean, k = 1) => { const w = new Walker((x, y, z) => [[x - .5, y - .5, z - .5, x + .5, y + .5, z + .5]], () => 'minecraft:stone'); w.ghost = ghost; w.flyK = k; w.place(0, 10, 0); w.yaw = 0; for (let i = 0; i < 40; i++) w.tick({ fwd: 1, side: 0, jump: true, sprint: false }); return w; };
  const a = go(true), b = go(true, 2); assert.ok(a.z > 5 && a.y > 15 && a.flying && !a.onGround, `${a.z} ${a.y}`); assert.ok(Math.abs(b.z / a.z - 2) < .02, `${b.z / a.z}`); assert.ok(go(false).z < .5);
});
test('предмет не подбирает, зомби не замечает', () => {
  const run = (ghost: boolean) => {
    const w = new World(), sent: any[] = []; for (let x = -12; x < 13; x++) for (let z = -12; z < 13; z++) w.set(`${x},9,${z}`, 'minecraft:stone');
    const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => sent.push(m)) as any, at = { t: 'player', box: [-.3, 10, -.3, .3, 11.8, .3] }; c.handle({ t: 'load', world: w.dump(), bes: [] }); c.stop();
    c.handle(ghost ? { ...at, ghost: true } : { ...at, pick: true, guard: { inv: false, diff: 2, eye: 1.62, hold: ['', ''], look: [0, 0] } }); c.stop(); c.items.spawn(.5, 10.2, .5, { id: 'minecraft:stick', count: 1 }, [0, 0, 0], 0); const z = c.mobs.spawn('zombie', 6, 10, 0, 90);
    for (let i = 0; i < 60; i++) { c.tick(1); c.stop(); } return { pick: sent.some(m => m.t === 'pick'), near: Math.hypot(z.x, z.z) };
  };
  const a = run(false), b = run(true); assert.ok(a.pick && a.near < 4, JSON.stringify(a)); assert.ok(!b.pick && b.near > 4, JSON.stringify(b));
});
