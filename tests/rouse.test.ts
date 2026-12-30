import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';

const dice = (n: number) => () => { n = n + 0x6d2b79f5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const FACE = ['north', 'south', 'east', 'west', 'up', 'down'];
const MIX = [...FACE.flatMap(f => [`observer[facing=${f},powered=false]`, `sticky_piston[extended=false,facing=${f}]`]), 'redstone_wire[east=none,north=none,power=0,south=none,west=none]', 'redstone_lamp[lit=false]', 'redstone_block',
  'oak_fence[east=false,north=false,south=false,waterlogged=false,west=false]', 'comparator[facing=north,mode=compare,powered=false]', 'repeater[delay=1,facing=east,locked=false,powered=false]', 'sand', 'sponge', 'tnt[unstable=false]', 'lava[level=0]', 'torch'];

// короткий путь (Redstone.rouse: слушать некому — не обходим) обязан дать то же, что полный обход
test('вода течёт среди редстоуна: короткое оповещение — как полное', () => {
  let flips = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const run = (short: boolean) => { Math.random = dice(5);
      const r = dice(seed), w = new World(), N = 20; for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) { w.set(`${x},0,${z}`, 'minecraft:stone'); for (let y = 1; y < 6; y++) if (r() < (seed > 6 ? .02 : .12)) w.set(`${x},${y},${z}`, 'minecraft:' + MIX[Math.floor(r() * MIX.length)]); }
      const c = new Core({ boxes: (q: string) => collisionOf(q) ?? null, full: () => true, variants: () => new Map(), random: dice(9) } as any, () => { }) as any; c.handle({ t: 'load', world: w.dump() }); c.stop();
      if (!short) c.red.earsAt = undefined; else assert.ok(c.red.earsAt);
      const was = JSON.stringify(c.world.dump());
      c.edit(Array.from({ length: 6 }, () => [`${Math.floor(r() * N)},7,${Math.floor(r() * N)}`, 'minecraft:water[level=0]']));  c.stop();
      for (let i = 0; i < 120; i++) c.tick(1); c.stop(); const now = JSON.stringify(c.world.dump()); if (now !== was) flips++; return now;
    };
    assert.equal(run(true), run(false), 'зерно ' + seed);
  }
  assert.equal(flips, 24);
});
