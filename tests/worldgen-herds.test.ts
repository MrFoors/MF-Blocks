// Животные нового чанка на настоящей земле: кто, где и куда смотрит — против записи игры (real-herds.json, 44 чанка, где стада точно есть)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameRandom } from '../src/core/random.ts';
import { herd, herdDice, type Wild } from '../src/core/entity/natural.ts';
import { BIOMES, setBiomeData } from '../src/core/world/biomes.ts';
import { World } from '../src/core/world/world.ts';
import { climateTable } from '../src/core/worldgen/climateTable.ts';
import { Region, type Chunk } from '../src/core/worldgen/chunk.ts';
import { Lands } from '../src/core/worldgen/endless.ts';
import { Decorator } from '../src/core/worldgen/features.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
import { D, gameFile, read } from './worldgenData.ts';

const g = read(new URL('real-herds.json', D)), bare = (s: string) => s.replace('minecraft:', '');
test('стада новых чанков — как в игре', async t => {
  const seed = BigInt(g.seed), names = climateTable().biomes; let l: Lands, dec: Decorator; try { l = await Lands.load(seed, gameFile); dec = await Decorator.load(names, gameFile); setBiomeData(Object.fromEntries(await Promise.all(names.map(async n => [n, await gameFile(`worldgen/biome/${n}.json`)])))); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const diff: string[] = []; let n = 0; const kinds = new Set<string>();
  const all = new Map<string, Chunk>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = all.get(k); if (!c) all.set(k, c = l.chunk(x, z)); return c; };
  for (const { chunk: [cx, cz], herd: want } of g.chunks) {
    const r = new Region(seed, cx, cz, chunk); dec.run(r, r.near); const w = new World(); w.min = -64; w.max = 319;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const c = chunk(cx + a, cz + b), id = c.pal.list.map((s, i) => i > 1 ? w.id(s) : 0); for (let h = 90; h < 384; h++) for (let i = 0; i < 256; i++) { const v = id[c.ids[h << 8 | i]]; if (v) w.setId((cx + a) * 16 + (i & 15), h - 64, (cz + b) * 16 + (i >> 4), v); } }
    const core = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }); core.handle({ t: 'load', world: w.dump(), bes: [], endless: true } as any); core.stop(); core.day.run = false; core.day.t = 6000; for (const k of core.world.chunks.keys()) (core as any).awake.add(k);
    const got: any[] = [], d = new GameRandom(1n), biome = (x: number, y: number, z: number) => r.biome(x, y, z), env: Wild = { ...core.herdEnv(), dice: d, biome, folk: (x, y, z) => BIOMES.get(biome(x, y, z))?.mobs, spot: c => Object.assign(core.mobs.spot(c), { biome: biome(c[0], c[1], c[2]) }) }, make = env.make;
    env.make = (type, at, yaw, pack) => { got.push(['minecraft:' + type, ...at, yaw]); return make(type, at, yaw, pack); };
    herd(env, cx, cz, 319, herdDice(seed, cx, cz)); n += want.length; for (const q of want) kinds.add(bare(q[0]));
    const f = (q: any) => q && [q[0], q[1], q[2], q[3], Math.fround(q[4]) || 0].join(' '); if (got.map(f).join() !== want.map(f).join()) { const i = Math.max(0, got.findIndex((q, i) => f(q) !== f(want[i]))); diff.push(`${cx},${cz} ${r.biome(cx * 16 + 8, 64, cz * 16 + 8)}: у нас ${got.length}, в игре ${want.length}; №${i} ${f(got[i])} — ${f(want[i])}`); }
  }
  console.log(`# животных ${n}, видов ${kinds.size}`); assert.deepEqual(diff, []);
});
