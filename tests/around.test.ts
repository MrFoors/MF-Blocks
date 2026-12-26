// Что моб помнит о блоках вокруг (base.ts: aroundOf, move) и луч взгляда (blind) — то же, что честный обход
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world/world.ts';
import { GameRandom } from '../src/core/random.ts';
import { HAS, aroundOf, blind, boxesNear, clipBox, move, type Ent, type Get } from '../src/core/entity/base.ts';

const peek = (w: World): Get => Object.assign((x: number, y: number, z: number) => w.at(x, y, z), { w });
const mob = (x: number, y: number, z: number) => ({ id: 1, kind: 'mob', x, y, z, xo: x, yo: y, zo: z, vx: 0, vy: -.0784, vz: 0, wide: .3, tall: 1.9, step: .6, tickCount: 0, removed: false, onGround: true, support: null, path: [] }) as unknown as Ent;

test('взгляд вдоль луча — как по всей коробке', () => {
  const r = new GameRandom(7n), w = new World(), kinds = ['minecraft:stone', 'minecraft:oak_fence[east=true,north=false,south=false,waterlogged=false,west=true]', 'minecraft:oak_slab[type=bottom,waterlogged=false]', 'minecraft:piston_head[facing=east,short=false,type=normal]', 'minecraft:piston_head[facing=down,short=false,type=normal]', 'minecraft:oak_stairs[facing=north,half=top,shape=straight,waterlogged=false]'];
  for (let i = 0; i < 500; i++) w.set(`${r.int(24) - 12},${r.int(12)},${r.int(24) - 12}`, kinds[r.int(kinds.length)]);
  const get = peek(w), at = () => [r.double() * 24 - 12, r.double() * 13 - .5, r.double() * 24 - 12]; let yes = 0;
  for (let i = 0; i < 6000; i++) {
    const a = at(), b = at(); if (i % 5 === 0) b[0] = a[0]; if (i % 7 === 0) b[1] = a[1]; if (i % 11 === 0) { a[2] = Math.floor(a[2]); b[2] = a[2]; } if (i % 2) for (const k of [0, 1, 2]) b[k] = a[k] + (b[k] - a[k]) * .2;
    const all = boxesNear(get, 0, [...a, ...a], [b[0] - a[0], b[1] - a[1], b[2] - a[2]]).some(c => clipBox(c, a, b) || [0, 1, 2].every(k => { const p = a[k] + (b[k] - a[k]) * .001; return c[k] <= p && p < c[k + 3]; }));
    assert.equal(blind(get, 0, a, b), all, `${a} → ${b}`); if (all) yes++;
  }
  assert.ok(yes > 500 && yes < 5500);
});
test('блок рядом сменился — моб это видит', () => {
  const w = new World(); for (let x = -3; x < 4; x++) for (let z = -3; z < 4; z++) w.set(`${x},4,${z}`, 'minecraft:stone'); const get = peek(w), e = mob(.5, 5, .5), step = () => { e.vy = -.0784; move(e, get, 0, .08); };
  step(); step(); assert.equal(e.y, 5); assert.deepEqual(e.support, [0, 4, 0]); assert.equal(aroundOf(e, get, 0), aroundOf(e, get, 0));
  w.set('9,5,9', 'minecraft:stone'); step(); assert.equal(e.y, 5); // далеко — ничего не меняет
  w.set('0,5,0', 'minecraft:water[level=0]'); assert.ok(aroundOf(e, get, 0)!.has & HAS.fluid); w.delete('0,5,0'); assert.ok(!(aroundOf(e, get, 0)!.has & HAS.fluid));
  w.delete('0,4,0'); step(); assert.ok(e.y < 5, 'опору убрали — падает'); assert.equal(e.onGround, false);
});
test('кусок мира ушёл — запомненное забыто', () => {
  const w = new World(); w.set('0,4,0', 'minecraft:stone'); const get = peek(w), e = mob(.5, 5, .5); assert.equal(aroundOf(e, get, 0)!.boxes.length, 1); w.dropChunk([...w.chunks.keys()][0]); assert.equal(w.at(0, 4, 0), undefined); assert.equal(aroundOf(e, get, 0)!.boxes.length, 0);
});
