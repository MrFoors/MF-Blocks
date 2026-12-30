// Ядро, когда игрок стоит в джунглях: node bench/stay.ts [тиков] — время тика и след
import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs'; import { deserialize } from 'node:v8';
import { climateTable } from '../src/core/worldgen/climateTable.ts'; import { setBiomeData } from '../src/core/world/biomes.ts';
import { Core } from '../src/server/core.ts'; import { makeEnv } from '../src/server/env.ts'; import { collisionOf } from '../src/core/world/collision.ts'; import { gameFile } from '../tests/worldgenData.ts';
// землю кладёт в /tmp замер walk.ts — сначала его
const N = +(process.argv[2] ?? 1200), names = climateTable().biomes; setBiomeData(Object.fromEntries(await Promise.all(names.map(async n => [n, await gameFile(`worldgen/biome/${n}.json`)]))));
const land = new Map(deserialize(readFileSync('/tmp/mfb-walk.bin')) as any[]); let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647; Math.random = rnd; Date.now = () => 1.7e12;
const core = new Core({ ...makeEnv(st => (collisionOf(st) ?? undefined) as any, () => [], () => new Map()), random: rnd } as any, () => {}), c = core as any, h = createHash('md5'), by: Record<string, number> = {}, L: number[] = [];
core.handle({ t: 'load', world: { pal: [], c: [], h: [-64, 319] }, bes: [], endless: true } as any); core.stop();
for (let a = 1; a <= 5; a++) for (let b = -2; b <= 2; b++) { const v: any = land.get(a + ',' + b); core.handle({ t: 'chunk', pal: v.pal, data: v.data, bes: [], flow: v.flow, area: v.area, mobs: [], zones: v.zones } as any); core.stop(); }
for (let t = 0; t < N; t++) { if (t === 200) c.perf.by = {}; core.handle({ t: 'player', box: [223.7, 115, 31.7, 224.3, 116.8, 32.3], guard: { inv: true, eye: 1.62 } } as any); core.stop(); const t0 = performance.now(); core.tick(1); if (t >= 200) L.push(performance.now() - t0);
  if (t % 40 === 0) { for (const e of core.sim as any[]) h.update([e.id, e.kind, e.x, e.y, e.z, e.hp].join()); h.update(core.world.size + ''); } }
L.sort((p, q) => p - q); const q = (v: number) => L[Math.min(L.length - 1, L.length * v | 0)].toFixed(1); console.log('тик: середина', q(.5), '· p95', q(.95), '· p99', q(.99), '· худший', q(1), '· всего', L.reduce((p, v) => p + v, 0).toFixed(0), 'мс;', Object.entries(c.perf.by as Record<string, number>).map(([k, v]) => k + ' ' + (v / L.length).toFixed(2)).join(', '));
console.log('сущностей', core.sim.length, 'след', h.digest('hex').slice(0, 12)); process.exit();
