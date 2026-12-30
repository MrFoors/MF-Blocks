// Ядро в пути: игрок летит 11 блоков/с над настоящей землёй бесконечного мира, куски приходят впереди и уходят сзади. node bench/walk.ts [тиков]
// Земля создаётся один раз и лежит в /tmp. «След» — свет, блоки и сущности за прогон: до и после ускорения должен совпасть
import { createHash } from 'node:crypto'; import { existsSync, readFileSync, writeFileSync } from 'node:fs'; import { deserialize, serialize } from 'node:v8';
import { Endless, type Tile } from '../src/core/worldgen/endless.ts'; import { climateTable } from '../src/core/worldgen/climateTable.ts'; import { setBiomeData } from '../src/core/world/biomes.ts';
import { Core } from '../src/server/core.ts'; import { makeEnv } from '../src/server/env.ts'; import { collisionOf } from '../src/core/world/collision.ts'; import { ck } from '../src/core/world/world.ts'; import { gameFile } from '../tests/worldgenData.ts';
const SEED = 20261225n, R = 2, X0 = -2, X1 = 8, FILE = '/tmp/mfb-walk.bin', N = +(process.argv[2] ?? 600), names = climateTable().biomes;
setBiomeData(Object.fromEntries(await Promise.all(names.map(async n => [n, await gameFile(`worldgen/biome/${n}.json`)]))));
if (!existsSync(FILE)) { const e = await Endless.load(SEED, gameFile), all: [string, Tile][] = []; for (let x = X0; x <= X1; x++) for (let z = -R; z <= R; z++) all.push([x + ',' + z, await e.tile(x, z)]); writeFileSync(FILE, serialize(all)); }
const land = new Map(deserialize(readFileSync(FILE)) as [string, Tile][]);
let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647; Math.random = rnd; Date.now = () => 1.7e12;
const sent: any[] = [], core = new Core({ ...makeEnv(st => (collisionOf(st) ?? undefined) as any, () => [], () => new Map()), random: rnd } as any, (e: any) => { if (e.t === 'light') sent.push(e.light ?? e); }), c = core as any;
core.handle({ t: 'load', world: { pal: [], c: [], h: [-64, 319] }, bes: [], endless: true } as any); core.stop(); c.light.watch = true;
const have = new Set<string>(), L: number[] = [], put: number[] = [], tick: number[] = [], h = createHash('md5'), at = (q: string) => q.split(',').map(Number);
for (let t = 0; t < N; t++) { const x = 32 + t * .545, cx = Math.floor(x / 64); let ms = 0;
  // новые куски — по одному в четыре тика, как их отдают потоки; первые — разом
  let left = t ? (t % 4 ? 0 : 1) : 99; const t0 = performance.now();
  for (let d = 0; d <= R && left; d++) for (let a = -d; a <= d && left; a++) for (let b = -d; b <= d && left; b++) { const k = (cx + a) + ',' + b, v = land.get(k); if (!v || have.has(k)) continue; have.add(k); left--; core.handle({ t: 'chunk', pal: v.pal, data: v.data, bes: [], flow: v.flow, area: v.area, mobs: [], zones: v.zones } as any); core.stop(); }
  for (const k of [...have]) if (Math.abs(at(k)[0] - cx) > R + 1) { have.delete(k); core.handle({ t: 'drop', k: ck(at(k)[0], at(k)[1]) } as any); core.stop(); }
  const t1 = performance.now();
  core.handle({ t: 'player', box: [x - .3, 115, 31.7, x + .3, 116.8, 32.3], guard: { inv: true, eye: 1.62 } } as any); core.stop(); const t4 = performance.now(); core.tick(1); const t5 = performance.now(); ms = t5 - t0;
  if (t) { L.push(ms); if (t1 - t0 > 1) put.push(t1 - t0); } if (t && t5 - t4 > 0) tick.push(t5 - t4);
  for (const l of sent.splice(0)) { h.update(JSON.stringify([l.all, l.min])); for (const p of [...l.list].sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2] || p[3] - q[3])) { h.update(p.slice(0, 4).join() + (p[4] < 0)); if (p[4] >= 0) h.update(l.bytes.subarray(p[4], p[4] + (p[3] < 0 ? 4096 : 256))); } } /* сами байты света, а не место, где они лежат в посылке */ if (t % 50 === 0) { for (const e of core.sim as any[]) h.update([e.id, e.kind, e.x, e.y, e.z, e.hp].join()); h.update(JSON.stringify(core.world.dump().c.map((q: any) => [q[0], q[1], q[2].length])) + core.world.size); } }
const say = (n: string, a: number[]) => { a.sort((p, q) => p - q); const q = (v: number) => (a[Math.min(a.length - 1, a.length * v | 0)] ?? 0).toFixed(1); console.log(n.padEnd(22), 'середина', q(.5), '· p95', q(.95), '· p99', q(.99), '· худший', q(1), '· всего', a.reduce((p, v) => p + v, 0).toFixed(0), 'мс'); };
say('шаг целиком', L); say('приход и уход кусков', put); say('тик', tick); console.log('сущностей', core.sim.length, 'след', h.digest('hex').slice(0, 12)); process.exit();
