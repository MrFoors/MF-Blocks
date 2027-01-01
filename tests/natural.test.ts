// Мобы появляются сами (core/entity/natural.ts): те же виды, места и повороты, что у игры от того же зерна (запись natural, данные биомов — из файлов игры), пределы, исчезают вдали, стада новых кусков
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { World } from '../src/core/world/world.ts';
import { GameRandom } from '../src/core/random.ts';
import { useSpawn } from '../src/core/entity/spawnFast.ts';
import { GROUPS, herd, lodged, may, roam, slimy, spread, type Pack, type Wild, placed, rests } from '../src/core/entity/natural.ts';
import { BORN } from '../src/core/entity/spawnRules.ts';
import { MOBS } from '../src/core/entity/mobs.ts';
import { KIN } from '../src/core/world/gen/items.ts';
import { BIOMES, setBiomeData } from '../src/core/world/biomes.ts';
import { box } from '../src/core/entity/base.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
import { gameFile } from './worldgenData.ts';

const root = new URL('..', import.meta.url).pathname, file = (p: string) => JSON.parse(readFileSync(root + p, 'utf8')), REC = (n: string) => `data/game/26.3/scenes/${n}.json`;
const biomes = async (names: string[]) => { try { const o: Record<string, any> = {}; await Promise.all([...new Set(names)].map(async n => { o[n] = await gameFile(`worldgen/biome/${n}.json`); })); setBiomeData(o); return true; } catch { return false; } };
const make = () => new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { });

for (const scene of ['natural', 'natural-nether']) test(`как в игре: кто, где и куда смотрит — ${scene}`, { skip: !existsSync(root + REC(scene)) && 'нет записи' }, async t => {
  const sc = file(`tests/scenes/${scene}.json`), rec = file(REC(scene)), hell = !!sc.dim; if (!await biomes(sc.actions.filter((a: any) => /wild|herd/.test(a[1]) && a[1] !== 'wildhome').map((a: any) => a[2]))) return t.skip('нет сети');
  const w = new World(); for (const s of sc.setup) if (s.length === 4) { if (s[3].endsWith(':air')) w.delete(s.slice(0, 3).join()); else w.set(s.slice(0, 3).join(), s[3]); } else for (let x = s[0]; x <= s[3]; x++) for (let y = s[1]; y <= s[4]; y++) for (let z = s[2]; z <= s[5]; z++) if (s[6].endsWith(':air')) w.delete(`${x},${y},${z}`); else w.set(`${x},${y},${z}`, s[6]);
  const core = make(); core.handle({ t: 'load', world: w.dump(), bes: [], dim: sc.dim } as any); core.stop(); core.day.run = false; core.day.t = 18000; const hero = sc.actions.find((a: any) => a[1] === 'hero').slice(2), got: any[] = [];
  core.handle({ t: 'player', box: [hero[0] - .3, hero[1], hero[2] - .3, hero[0] + .3, hero[1] + 1.8, hero[2] + .3], guard: { inv: false, diff: 2, eye: 1.62 } } as any); core.stop();
  const d = new GameRandom(0n); let biome = '', home: number[] | null = null, act = -1, tries = 0, seed = 0n, now: number[][] = [];
  const env: Wild = { ...core.wildEnv(), ...!hell && { sea: 103 }, seed: BigInt(rec.seed), dice: d, biome: () => biome, spot: c => Object.assign(core.mobs.spot(c), { biome }), folk: () => BIOMES.get(biome)?.mobs, live: (x, z) => Math.abs(x) <= 2 && Math.abs(z) <= 2 }, fits = env.fits;
  env.fits = (type, at) => { const b = box({ kind: 'mob', type, x: at[0], y: at[1], z: at[2], wide: Math.fround(MOBS[type].w) * (BORN[type] ?? 1) / 2, tall: Math.fround(MOBS[type].h) * (BORN[type] ?? 1) } as any); return fits(type, at) && !now.some(q => q[0] < b[3] && q[3] > b[0] && q[1] < b[4] && q[4] > b[1] && q[2] < b[5] && q[5] > b[2]); };
  env.make = (type, at, yaw, pack: Pack) => {
    got.push([act, tries, type, at[0], at[1], at[2], yaw]); let alone = false; if (type === 'tropical_fish') { d.double(); d.double(); d.float(); alone = !pack.first && !(d.float() < .9); pack.first ??= 1; } // одиночка ли — решает finalizeSpawn
    const real = sizes.get(act + ':' + tries)?.[now.length]; now.push(box({ kind: 'mob', type, x: at[0], y: at[1], z: at[2], wide: Math.fround(real?.[7] ?? MOBS[type].w) / 2, tall: Math.fround(real?.[8] ?? MOBS[type].h) } as any)); /* размер куба и детёныш — случайные, из записи */ d.seed(seed * 31n + BigInt(now.length)); return alone; };
  const note: string[] = [], sizes = new Map<string, any[]>(); for (const q of rec.wild) { const k = q[0] + ':' + q[1]; sizes.has(k) ? sizes.get(k)!.push(q) : sizes.set(k, [q]); }
  for (const a of sc.actions) {
    if (a[1] === 'time') core.day.t = a[2]; if (a[1] === 'wildhome') { home = a.slice(2, 5); env.home = home; /* в сцене Незера она — в нём же, а в ядре у Незера её нет */ } if (a[1] !== 'wild' && a[1] !== 'herd') continue; act++; biome = a[2]; const own = a[1] === 'wild', base = own ? a[7] : a[5], n = own ? a[8] : a[6];
    for (tries = 0; tries < n; tries++) { seed = BigInt(base + tries); now = []; const mix = BigInt.asIntN(64, seed * 0x9e3779b97f4a7c15n); /* соседние зёрна дают похожие начала */ d.seed(mix); if (own) spread(a[3], env, a.slice(4, 7)); else herd(env, a[3], a[4], hell ? 255 : 319, new GameRandom(mix)); while (note.length < got.length) note.push(a.join()); }
  }
  for (let i = 0; i < got.length; i++) if (rec.wild[i]?.[2] === 'husk' && !rec.wild[i][6] && got[i][2] === 'husk') got[i][6] = 0; // верхом на верблюде повернулся сам
  const f = (q: any) => [...q.slice(0, 6), /slime|cube/.test(q[2]) ? 0 : Math.fround(q[6])] /* слизень при появлении поворачивается сам */, want = rec.wild; for (let i = 0; i < Math.max(want.length, got.length); i++) if (String(want[i] && f(want[i])) !== String(got[i] && f(got[i]))) assert.deepEqual(got[i], want[i], `№ ${i} из ${want.length}: ${note[i]}`);
  assert.ok(got.length > 1000);
});

/** равнина: камень, пещера, трава; куски вокруг игрока живые */
const land = (half: number) => {
  const w = new World(); for (let x = -half; x < half; x++) for (let z = -half; z < half; z++) for (let y = 0; y < 12; y++) if (y < 4 || y > 7) w.set(`${x},${y},${z}`, y === 11 ? 'minecraft:grass_block[snowy=false]' : 'minecraft:stone');
  const core = make(); core.handle({ t: 'load', world: w.dump(), bes: [] } as any); core.stop(); core.world.endless = true; for (const k of core.world.chunks.keys()) (core as any).awake.add(k); core.day.run = false; core.handle({ t: 'wild', seed: '5', home: [0, 12, 0] } as any);
  core.handle({ t: 'player', box: [.2, 12, .2, .8, 13.8, .8], guard: { inv: true, diff: 2, eye: 1.62, look: [0, 0] } } as any); core.stop(); return core;
};
const mobs = (core: Core) => (core.sim as any[]).filter(e => e.kind === 'mob'), step = (core: Core, n: number, f?: () => void) => { for (let i = 0; i < n; i++) { core.tick(1); core.stop(); f?.(); } };

test('ночью вокруг игрока: не ближе 24 блоков, не больше предела; в мирной — без монстров; в редакторе — никого', async t => {
  if (!await biomes(['plains'])) return t.skip('нет сети');
  const core = land(96), seen = new Set<any>(); core.day.t = 18000;
  step(core, 300, () => { const by: Record<string, number> = {}; for (const e of mobs(core)) { by[KIN[e.type]] = (by[KIN[e.type]] ?? 0) + 1; if (!seen.has(e)) { seen.add(e); assert.ok(Math.hypot(e.x - .5, e.y - 12, e.z - .5) > 23, `${e.type} появился рядом`); } } for (const [g, max] of GROUPS) assert.ok((by[g] ?? 0) < max + 8, `${g}: ${by[g]}`); }); // последняя стая может перелиться
  assert.ok(seen.size > 20, `появилось ${seen.size}`); assert.ok([...seen].some(e => KIN[e.type] === 'monster'));
  const calm = land(64); calm.day.t = 18000; calm.handle({ t: 'player', box: [.2, 12, .2, .8, 13.8, .8], guard: { inv: true, diff: 0, eye: 1.62, look: [0, 0] } } as any); step(calm, 200); assert.ok(!mobs(calm).some(e => KIN[e.type] === 'monster'));
  const edit = land(64); edit.world.endless = false; edit.day.t = 18000; step(edit, 100); assert.equal(mobs(edit).length, 0);
});

test('новый кусок получает стада один раз, животные не пропадают', async t => {
  if (!await biomes(['plains'])) return t.skip('нет сети');
  const core = land(96); core.day.t = 6000; (core as any).herds = [...core.world.chunks.keys()]; step(core, core.world.chunks.size + 1); const n = mobs(core).filter(e => KIN[e.type] === 'creature').length;
  assert.ok(n > 4, `животных ${n}`); assert.equal((core as any).herds.length, 0); step(core, 100); assert.ok(mobs(core).filter(e => KIN[e.type] === 'creature').length >= n);
});

test('слизневые чанки: каждый десятый, от зерна мира', () => {
  let n = 0; for (let x = -50; x < 50; x++) for (let z = -50; z < 50; z++) if (slimy(x, z, 12345n)) n++; assert.ok(n > 850 && n < 1150, `${n} из 10000`);
});

test('в хижине ведьмы — только ведьмы и кошки, у аванпоста — разбойники', () => {
  const f = { by: { monster: [['zombie', 95, 4, 4]], ambient: [['bat', 10, 8, 8]] } } as any, zone = [{ id: 'swamp_hut', boxes: [[0, 64, 0, 6, 70, 8]] }]; const at = (x: number) => lodged(f, zone, x, 65, 3);
  assert.deepEqual([at(6).by.monster[0][0], at(6).by.creature[0][0], at(6).by.ambient[0][0]], ['witch', 'cat', 'bat']); assert.equal(at(7), f);
  assert.deepEqual(lodged(f, [{ id: 'pillager_outpost', boxes: [[0, 64, 0, 6, 70, 8]] }], 3, 65, 3).by.monster, [['pillager', 1, 1, 1]], 'у аванпоста — разбойники');
  const fort = [{ id: 'fortress', boxes: [[0, 60, 0, 4, 66, 4], [20, 60, 20, 24, 66, 24]] }], in_ = (x: number, z: number, under?: string) => lodged(f, fort, x, 62, z, under).by.monster[0][0];
  assert.deepEqual([in_(2, 2), in_(10, 10), in_(10, 10, 'minecraft:nether_bricks'), in_(30, 10, 'minecraft:nether_bricks')], ['blaze', 'zombie', 'blaze', 'zombie'], 'крепость Незера: в частях, а на её кирпиче — и между ними');
});

test('замершие за дальностью симуляции — тоже в счёт: за краем не копятся', () => {
  const one = (g: string) => Object.keys(KIN).find(t => KIN[t] === g)!, full = GROUPS.filter(([g]) => g !== 'water_creature').flatMap(([g, max]) => Array.from({ length: max }, () => ({ type: one(g), x: 0, y: 60, z: 0 })));
  const tries = (still: number) => { let n = 0; const env = { dice: new GameRandom(1n), min: 0, live: () => true, folk: () => undefined, get: () => undefined, wall: () => false, far: () => null, top: () => { n++; return 60; } } as unknown as Wild;
    roam(env, { x: 0, y: 60, z: 0 }, 1, false, full, 5, Array.from({ length: still }, () => ({ type: 'squid' }))); return n; };
  assert.ok(tries(0) > 0); assert.ok(tries(4) > 0); assert.equal(tries(5), 0);
});

test('подводная крепость: стражи рождаются в воде сами, а дно им не нужно', () => {
  const w = new World(); for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) { for (let y = 40; y < 60; y++) w.set(`${x},${y},${z}`, 'minecraft:water[level=0]'); w.set(`${x},60,${z}`, 'minecraft:prismarine'); }
  const env = { get: (x: number, y: number, z: number) => w.at(x, y, z), sea: 63, spot: ([x, y, z]: number[]) => ({ at: (a: number, b: number, c: number) => w.at(x + a, y + b, z + c), y, top: 60, diff: 2, block: 0, sky: 0, raw: 0, biome: 'deep_ocean' }) } as any, d = new GameRandom(1n);
  assert.ok(may('guardian', env, 8, 50, 8, d)); assert.ok(!may('zombie', env, 8, 50, 8, d), 'зомби на воде не встанет');
});

test('опора по номерам блоков — та же, что по строкам: все виды мобов', () => {
  const w = new World(), S = ['', 'stone', 'grass_block[snowy=false]', 'water[level=0]', 'lava[level=0]', 'oak_leaves[distance=1,persistent=false,waterlogged=false]', 'powder_snow', 'sweet_berry_bush[age=3]', 'short_grass', 'rail[shape=north_south,waterlogged=false]', 'stone_slab[type=bottom,waterlogged=false]', 'stone_slab[type=bottom,waterlogged=true]', 'fire[age=0,east=false,north=false,south=false,up=false,west=false]', 'wither_rose', 'magma_block', 'ice', 'sand', 'glass', 'bedrock', 'redstone_block'].map(s => s && 'minecraft:' + s);
  S.forEach((a, x) => S.forEach((b, z) => { w.setId(x, 0, z, w.id(a)); w.setId(x, 1, z, w.id(b)); w.setId(x, 2, z, w.id(S[(x * 7 + z * 3) % S.length])); })); const get = (x: number, y: number, z: number) => w.at(x, y, z), env = { get, ids: { at: (x: number, y: number, z: number) => w.idAt(x, y, z), pal: w.pal } } as any;
  let yes = 0; for (const t of Object.keys(MOBS)) for (let x = 0; x < S.length; x++) for (let z = 0; z < S.length; z++) for (const y of [0, 1, 2]) { const r = placed(t, get, x, y, z); assert.equal(rests(t, env, x, y, z), r, `${t}: ${[y - 1, y, y + 1].map(h => get(x, h, z))}`); if (r) yes++; } assert.ok(yes > 1000);
});

test('перебор мест на Rust — те же мобы на тех же местах', async t => {
  if (!await biomes(['plains'])) return t.skip('нет сети'); const was = Math.random;
  const run = (fast: boolean) => { let s = 7; Math.random = () => (s = s * 16807 % 2147483647) / 2147483647; useSpawn(fast); const core = land(96), out: string[] = []; core.day.t = 18000;
    for (let q = 0; q < 6; q++) { step(core, 60, () => { out.push(mobs(core).map(e => [e.type, e.x, e.y, e.z, e.yaw].join()).join(';')); }); // между тиками — навес, яма до дна, новые блоки: верхи столбцов меняются
      for (let i = 0; i < 40; i++) { const x = (i * 37 + q * 11) % 180 - 90, z = (i * 53 + q * 7) % 180 - 90; core.world.setId(x, 20 + q, z, core.world.id('minecraft:oak_planks')); for (let y = 0; y < 12; y++) core.world.setId(-x, y, z, 0); } }
    return out; };
  try { const a = run(false), b = run(true); assert.ok(new Set(a.at(-1)!.split(';')).size > 20, 'мобы есть'); assert.deepEqual(b, a); } finally { Math.random = was; useSpawn(true); }
});
