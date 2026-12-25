// Мобы появляются сами (core/entity/natural.ts): те же виды, места и повороты, что у игры от того же зерна (запись natural, данные биомов — из файлов игры), пределы, исчезают вдали, стада новых кусков
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ck } from '../src/core/world/world.ts';
import { World } from '../src/core/world/world.ts';
import { GameRandom } from '../src/core/random.ts';
import { GROUPS, herd, roam, slimy, spread, type Pack, type Wild } from '../src/core/entity/natural.ts';
import { MOBS } from '../src/core/entity/mobs.ts';
import { KIN } from '../src/core/world/gen/items.ts';
import { BIOMES, setBiomeData } from '../src/core/world/biomes.ts';
import { box } from '../src/core/entity/base.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
import { gameFile } from './worldgenData.ts';

const root = new URL('..', import.meta.url).pathname, file = (p: string) => JSON.parse(readFileSync(root + p, 'utf8')), REC = 'data/game/26.3/scenes/natural.json';
const biomes = async (names: string[]) => { try { const o: Record<string, any> = {}; await Promise.all([...new Set(names)].map(async n => { o[n] = await gameFile(`worldgen/biome/${n}.json`); })); setBiomeData(o); return true; } catch { return false; } };
const make = () => new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { });

test('как в игре: кто, где и куда смотрит', { skip: !existsSync(root + REC) && 'нет записи' }, async t => {
  const sc = file('tests/scenes/natural.json'), rec = file(REC); if (!await biomes(sc.actions.filter((a: any) => /wild|herd/.test(a[1]) && a[1] !== 'wildhome').map((a: any) => a[2]))) return t.skip('нет сети');
  const w = new World(); for (const s of sc.setup) if (s.length === 4) { if (s[3].endsWith(':air')) w.delete(s.slice(0, 3).join()); else w.set(s.slice(0, 3).join(), s[3]); } else for (let x = s[0]; x <= s[3]; x++) for (let y = s[1]; y <= s[4]; y++) for (let z = s[2]; z <= s[5]; z++) if (s[6].endsWith(':air')) w.delete(`${x},${y},${z}`); else w.set(`${x},${y},${z}`, s[6]);
  const core = make(); core.handle({ t: 'load', world: w.dump(), bes: [] } as any); core.stop(); core.day.run = false; core.day.t = 18000; const hero = sc.actions.find((a: any) => a[1] === 'hero').slice(2), got: any[] = [];
  core.handle({ t: 'player', box: [hero[0] - .3, hero[1], hero[2] - .3, hero[0] + .3, hero[1] + 1.8, hero[2] + .3], guard: { inv: false, diff: 2, eye: 1.62 } } as any); core.stop();
  const d = new GameRandom(0n); let biome = '', home: number[] | null = null, act = -1, tries = 0, seed = 0n, now: number[][] = [];
  const env: Wild = { ...core.wildEnv(), sea: 103, seed: BigInt(rec.seed), dice: d, biome: () => biome, spot: c => Object.assign(core.mobs.spot(c), { biome }), folk: () => BIOMES.get(biome)?.mobs, live: (x, z) => Math.abs(x) <= 2 && Math.abs(z) <= 2 }, fits = env.fits;
  env.fits = (type, at) => { const b = box({ kind: 'mob', type, x: at[0], y: at[1], z: at[2], wide: Math.fround(MOBS[type].w) / 2, tall: Math.fround(MOBS[type].h) } as any); return fits(type, at) && !now.some(q => q[0] < b[3] && q[3] > b[0] && q[1] < b[4] && q[4] > b[1] && q[2] < b[5] && q[5] > b[2]); };
  env.make = (type, at, yaw, pack: Pack) => {
    got.push([act, tries, type, at[0], at[1], at[2], yaw]); let alone = false; if (type === 'tropical_fish') { d.double(); d.double(); d.float(); alone = !pack.first && !(d.float() < .9); pack.first ??= 1; } // одиночка ли — решает finalizeSpawn
    const real = rec.wild[got.length - 1]; now.push(box({ kind: 'mob', type, x: at[0], y: at[1], z: at[2], wide: Math.fround(real?.[7] ?? MOBS[type].w) / 2, tall: Math.fround(real?.[8] ?? MOBS[type].h) } as any)); /* размер куба и детёныш — случайные, из записи */ d.seed(seed * 31n + BigInt(now.length)); return alone; };
  const note: string[] = [];
  for (const a of sc.actions) {
    if (a[1] === 'time') core.day.t = a[2]; if (a[1] === 'wildhome') { home = a.slice(2, 5); env.home = home; } if (a[1] !== 'wild' && a[1] !== 'herd') continue; act++; biome = a[2]; const own = a[1] === 'wild', base = own ? a[7] : a[5], n = own ? a[8] : a[6];
    for (tries = 0; tries < n; tries++) { seed = BigInt(base + tries); now = []; const mix = BigInt.asIntN(64, seed * 0x9e3779b97f4a7c15n); /* соседние зёрна дают похожие начала */ d.seed(mix); if (own) spread(a[3], env, a.slice(4, 7)); else herd(env, a[3], a[4], 319, new GameRandom(mix)); while (note.length < got.length) note.push(a.join()); }
  }
  const f = (q: any) => [...q.slice(0, 6), /slime|cube/.test(q[2]) || q[2] === 'husk' && !q[6] ? 0 : Math.fround(q[6])] /* слизень при появлении поворачивается сам, кадавр верхом на верблюде — тоже */, want = rec.wild; for (let i = 0; i < Math.max(want.length, got.length); i++) if (String(want[i] && f(want[i])) !== String(got[i] && f(got[i]))) assert.deepEqual(got[i], want[i], `№ ${i} из ${want.length}: ${note[i]}`);
  assert.ok(got.length > 1000);
});
