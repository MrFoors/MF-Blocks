// Высота мира (docs/worldgen.md, раздел 4): низ — из мира. Одна и та же сцена в редакторе (низ 0) и в глубоком мире (низ −64, сцена сдвинута
// вниз на 64) обязана идти одинаково, тик в тик: вода, лава, песок, редстоун, рост, опора, свет, мобы, предметы.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
import { setBlocks } from '../src/core/world/blocks.ts';
import { GameRandom } from '../src/core/random.ts';
import { load } from '../tools/gamedata.ts';

const g0 = load(new URL('..', import.meta.url).pathname), B: Parameters<typeof setBlocks>[0] = {};
for (const b of g0.blocks) B[b.name.slice(10)] = { props: b.props || {}, def: Object.fromEntries((g0.states.props[b.default] || '').split(',').filter(Boolean).map((p: string) => p.split('='))) };
setBlocks(B, Object.keys(B), 5000);
const M = 'minecraft:';

/** сцена у самого дна: [x, y от дна, z, состояние] */
const scene = (): [number, number, number, string][] => {
  const out: [number, number, number, string][] = [], put = (x: number, y: number, z: number, s: string) => out.push([x, y, z, M + s]);
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) if (Math.abs(x) > 3 || Math.abs(z) > 3) put(x, 0, z, 'stone'); // посередине — дыра до самого низа
  for (let x = -12; x <= 12; x++) for (const z of [-12, 12]) for (let y = 1; y < 5; y++) { put(x, y, z, 'stone'); if (x > -12 && x < 12 || z < 0) put(z, y, x, 'stone'); }
  put(-4, 3, 0, 'water[level=0]'); put(8, 4, 8, 'lava[level=0]'); put(0, 6, 0, 'sand'); put(1, 7, 1, 'gravel'); put(6, 5, -6, 'red_sand');
  put(-8, 1, -8, 'farmland[moisture=7]'); put(-8, 2, -8, 'wheat[age=0]'); put(-9, 1, -8, 'water[level=0]'); put(-6, 1, -6, 'dirt'); put(-6, 2, -6, 'oak_sapling[stage=1]'); put(-10, 1, 4, 'grass_block[snowy=false]'); put(-9, 1, 4, 'dirt');
  put(5, 1, -9, 'redstone_block'); for (let x = 6; x < 10; x++) put(x, 1, -9, 'redstone_wire[east=side,north=none,power=0,south=none,west=side]'); put(10, 1, -9, 'sticky_piston[extended=false,facing=up]'); put(10, 2, -9, 'slime_block');
  put(0, 1, 9, 'torch'); put(2, 1, 9, 'glow_lichen[down=true,east=false,north=false,south=false,up=false,waterlogged=false,west=false]'); put(4, 1, 9, 'red_mushroom'); put(3, 0, 0, 'sand'); put(2, 0, 2, 'rail[shape=north_south,waterlogged=false]');
  const drip = (x: number, y: number, z: number, d: string) => put(x, y, z, `pointed_dripstone[thickness=tip,vertical_direction=${d},waterlogged=false]`); drip(-2, 0, -2, 'up'); drip(9, 4, 2, 'down'); put(9, 5, 2, 'stone'); // сосулька — под камнем, его ниже уберут
  return out;
};
function run(min: number) {
  const r = new GameRandom(77n), rnd = () => r.double(), c = new Core({ ...makeEnv(() => undefined, () => [], () => new Map()), random: rnd }, () => { }), w = new World();
  if (min) { w.min = min; w.max = 319; } for (const [x, y, z, s] of scene()) w.set(`${x},${y + min},${z}`, s);
  c.handle({ t: 'load', world: w.dump() }); c.stop(); assert.equal(c.world.min, min);
  const edit = (cells: [number, number, number, string | null][]) => { c.handle({ t: 'edit', cells: cells.map(([x, y, z, s]): [string, string | null] => [`${x},${y + min},${z}`, s && M + s]) }); c.stop(); };
  edit([[-4, 3, 1, 'water[level=0]'], [8, 4, 7, 'stone'], [0, 5, 0, 'sand'], [4, 0, 0, null], [0, 0, 9, null], [5, 1, -9, 'redstone_block'], [6, 4, -6, 'sand'], [9, 5, 2, null], [-2, 1, -2, 'stone']]);
  for (const [t, x, z] of [['cow', -5, 5], ['zombie', 5, 5], ['chicken', 0, -5], ['bat', 0, -5], ['parrot', 3, 3], ['villager', 8, 0], ['slime', -8, 8], ['skeleton', 9, -4]] as [string, number, number][]) c.mobs.spawn(t, x + .5, 1 + min, z + .5, 30);
  const log: unknown[] = [];
  for (let i = 0; i < 400; i++) {
    c.tick(1); if (i % 20) continue;
    const near = (v: number) => Math.round(v * 1e4) / 1e4;
    log.push([[...c.world.entries()].map(([k, s]) => { const [x, y, z] = k.split(',').map(Number); return `${x},${y - min},${z} ${s}`; }).sort(), c.sim.map((e: any) => [e.kind, e.type ?? '', near(e.x), near(e.y - min), near(e.z)])]);
  }
  c.stop(); return log;
}
test('у дна −64 всё идёт так же, как у дна 0', () => {
  const a = run(0), b = run(-64); assert.ok((a.at(-1) as any[])[0].some((s: string) => /water\[level=[1-9]/.test(s)), 'вода течёт');
  a.forEach((v, i) => assert.deepEqual(b[i], v, 'тик ' + i * 20));
});
test('мир помнит свою высоту: запись, чтение, края; старая запись — от нуля', () => {
  const w = new World(); w.min = -64; w.max = 319; assert.equal(w.top(5, 5), -65); w.set('5,-64,5', M + 'bedrock'); w.set('5,-1,5', M + 'stone'); assert.equal(w.top(5, 5), -1);
  const d = JSON.parse(JSON.stringify(w.dump())), q = new World(); q.load(d); assert.deepEqual([q.min, q.max, q.get('5,-64,5'), JSON.stringify(q.dump())], [-64, 319, M + 'bedrock', JSON.stringify(d)]);
  const e = new World(); e.set('0,0,0', M + 'stone'); assert.equal(e.dump().h, undefined); q.load(e.dump()); assert.deepEqual([q.min, q.max, q.top(9, 9)], [0, 1023, -1]);
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }); c.handle({ t: 'load', world: w.dump() }); c.stop();
  const lv = c.level, s = lv.id(M + 'stone'); assert.equal(lv.setBlock(0, -65, 0, s), false); assert.equal(lv.setBlock(0, -64, 0, s), true); assert.equal(lv.setBlock(0, 320, 0, s), false); assert.equal(lv.setBlock(0, 319, 0, s), true);
});
