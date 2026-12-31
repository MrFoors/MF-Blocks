// Шаг сущности на Rust (path.rs, stride) — до бита как прежний код (move в base.ts)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { World } from '../src/core/world/world.ts';
import { info } from '../src/core/world/game.ts';
import { move, type Ent, type Get } from '../src/core/entity/base.ts';
import { fastStride, usePath } from '../src/core/entity/ai/pathFast.ts';

void readFileSync; let seed = 11; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = <T>(l: T[]) => l[Math.floor(r() * l.length)];
const BLOCKS = ['stone', 'oak_slab[type=bottom,waterlogged=false]', 'oak_slab[type=top,waterlogged=false]', 'oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]', 'oak_stairs[facing=east,half=top,shape=inner_left,waterlogged=false]', 'oak_fence[east=true,north=false,south=false,waterlogged=false,west=true]', 'cobblestone_wall[east=low,north=none,south=tall,up=true,waterlogged=false,west=none]', 'snow[layers=3]', 'farmland[moisture=0]', 'white_carpet', 'cactus[age=0]', 'chest[facing=north,type=single,waterlogged=false]', 'hopper[enabled=true,facing=down]', 'cauldron', 'slime_block', 'soul_sand', 'lantern[hanging=false,waterlogged=false]', 'piston_head[facing=up,short=false,type=normal]', 'honey_block', 'water[level=0]', 'powder_snow'].map(s => 'minecraft:' + s);
test('шаг, ступенька и опора: Rust — как прежний код', () => {
  assert.ok(info(BLOCKS[1])?.collision, 'нет таблиц игры'); let fast = 0, n = 0, steps = 0, held = 0;
  for (let k = 0; k < 40; k++) {
    const w = new World().keep(), dense = pick([.05, .2, .45]), snow = k % 8 === 7; for (let x = -6; x < 7; x++) for (let z = -6; z < 7; z++) for (let y = 0; y < 6; y++) if (r() < (y ? dense : .8)) w.set(`${x},${y},${z}`, pick(snow ? BLOCKS : BLOCKS.slice(0, -1)));
    const get: Get = Object.assign((x: number, y: number, z: number) => w.at(x, y, z), { w });
    for (let i = 0; i < 1500; i++) {
      const wide = pick([.125, .2, .3, .45, .7, .98]), tall = pick([.25, .5, .7, 1.4, 1.95, 2.9]), snap = r() < .6, at = (v: number) => snap ? Math.round(v * 16) / 16 : v, v = () => r() < .15 ? 0 : (r() - .5) * pick([1e-7, .02, .3, 1.5]);
      const e = { id: 1, kind: 'mob', type: 'cow', x: at((r() - .5) * 9), y: at(r() * 6 - .5), z: at((r() - .5) * 9), vx: v(), vy: r() < .6 ? -.0784 : v(), vz: v(), wide, tall, step: pick([0, .6, 1, 1.5]), onGround: r() < .6, ledge: r() < .3, support: null, path: [], bounce: 0 } as unknown as Ent, push = r() < .1 ? [v(), v(), v()] : undefined, one = (on: boolean) => { const c = structuredClone(e); usePath(on); try { if (on && fastStride(get, 0, c, push ?? [c.vx, c.vy, c.vz], !!push)) fast++; move(c, get, 0, .08, push?.slice()); } finally { usePath(true); } return c; };
      const a = one(false), b = one(true); n++; if (a.y > e.y && e.vy < 0) steps++; if (a.support) held++; for (const c of [a, b]) for (const f of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'went'] as const) (c as any)[f] += 0; // −0 и 0 — одно и то же
      const show = (c: Ent) => JSON.stringify([c.x, c.y, c.z, c.vx, c.vy, c.vz, c.onGround, c.hcol, c.support, c.ledge, c.went, c.path]); assert.equal(show(b), show(a), `мир ${k}, случай ${i}`);
    }
  }
  assert.ok(fast > n * .85, `модуль считал ${fast} из ${n}`); assert.ok(steps > 500 && held > 5000, `ступенек ${steps}, опор ${held}`);
});
