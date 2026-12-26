// Где в мире постройки — против записи игры (places.json): три числа мира, круг в 120 чанков, каждая с коробкой и частями
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { crc32 } from 'node:zlib';
import { Site, place } from '../src/core/structure/list.ts';
import { around, landOf, lay, split } from '../src/core/worldgen/built.ts';
import { Region, type Chunk } from '../src/core/worldgen/chunk.ts';
import { climateTable } from '../src/core/worldgen/climateTable.ts';
import { DARK, Decorator, GROVE, YARD } from '../src/core/worldgen/features.ts';
import { Endless, Lands, type Tile } from '../src/core/worldgen/endless.ts';
import { Places } from '../src/core/worldgen/places.ts';
import { World } from '../src/core/world/world.ts';
import { D, gameFile, read } from './worldgenData.ts';

const g = read(new URL('places.json', D)), posts = read(new URL('outposts.json', D)), monuments = read(new URL('monuments.json', D)), mansions = read(new URL('mansions.json', D)), ours = /^(abandoned_camp|ancient_city|buried_treasure|desert_pyramid|igloo|jungle_pyramid|mansion|mineshaft|monument|ocean_ruin|pillager_outpost|ruined_portal|shipwreck|stronghold|swamp_hut|trail_ruins|trial_chambers|village_)/;
for (const [seed, list] of Object.entries(g.seeds) as [string, any[]][]) test('места построек — как в игре, число мира ' + seed, async t => {
  let p: Places; try { p = await Places.load(BigInt(seed), gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const want = list.filter(l => ours.test(l[0])).map(l => JSON.stringify(l)).sort(), got: string[] = [], R = 120, t0 = performance.now();
  for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) for (const s of await p.at(x, z)) got.push(JSON.stringify([s.kind, x, z, s.box, s.pieces.length, crc32(s.pieces.map(q => `[${q.box.join(',')}];`).join(''))]));
  got.sort(); console.log(`${seed}: ${got.length} построек, ${Math.round(performance.now() - t0)} мс`);
  const w = new Set(want), h = new Set(got), miss = want.filter(x => !h.has(x)), extra = got.filter(x => !w.has(x)); if (miss.length + extra.length) console.log('нет', miss.length, miss.slice(0, 12), '\nлишние', extra.length, extra.slice(0, 12));
  assert.deepEqual(got, want);
});

test('блоки построек на настоящей земле — как в игре: 13 видов, три аванпоста — вместе с землёй под ними', async t => {
  const seed = BigInt(g.seed); let l: Lands, p: Places; try { l = await Lands.load(seed, gameFile); p = await Places.load(seed, gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const lands = new Map<string, Chunk>(), get = async (x: number, z: number) => { const k = x + ',' + z; let c = lands.get(k); if (!c) lands.set(k, c = l.chunk(x, z, await p.beard(x, z))); return c; }, full = (s: string) => s.replace(/\[(.*)\]/, (_, q) => '[' + q.split(',').sort().join(',') + ']');
  for (const b of [...g.builds, ...posts.builds, ...monuments.builds, ...mansions.builds]) await t.test(b.kind + ' ' + b.chunk, async () => {
    const s = (await p.at(b.chunk[0], b.chunk[1])).find(s => s.kind === b.kind)!, [x0, , z0, x1, , z1] = s.box.map(v => v >> 4), ground = await around(get, x0 - 1, z0 - 1, x1 + 1, z1 + 1), w = new Site(landOf(p, ground)), parts = s.again();
    let fitted = 0; for (const [k, want] of Object.entries(b.ground ?? {}) as [string, number[]][]) { const [x, z] = k.split(',').map(Number), c = await get(x, z), names = c.pal.list.map(s => full(s || 'minecraft:air')); if (!await p.beard(x, z) || (await p.over(x, z, x, z)).some(o => (o.fit || o.bury) && o !== s)) continue; fitted++; // рядом другая (камеры под аванпостом) — в записи её нет; // за краем подгонки — обычная земля, её сверяет worldgen-biomes
      for (let h = 0; h < 24; h++) assert.equal(crc32(Array.from(c.ids.subarray(h * 4096, (h + 1) * 4096), v => names[v] + ';').join('')), want[h], `земля чанка ${k}, слои от ${h * 16 - 64}`); } if (b.ground) assert.ok(fitted > 8, `подогнано чанков ${fitted}`);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) for (const _ of place(b.kind, seed, parts, w, [x, z])); // без подгонки под соседей: в записи её нет
    const cells = new Map<string, [number, string][]>(), count: Record<string, number> = {}, data: any[] = [], mobs: any[] = [];
    for (const [cx, q] of split(s, w)) for (const [x, y, z, st] of q.cells) { const c = ground.get(cx)!, was = c.pal.list[c.idAt(x, y, z)] || 'minecraft:air', now = full(st ?? 'minecraft:air'); if (full(was) === now) continue; count[now] = (count[now] ?? 0) + 1; const k = cx + '|' + y, a = cells.get(k); const e: [number, string] = [(z & 15) << 4 | x & 15, now]; if (a) a.push(e); else cells.set(k, [e]); }
    const layers: any = {}; for (const [k, a] of cells) { const [c, y] = k.split('|'); (layers[c] ??= {})[y] = [a.length, crc32(a.sort((a, b) => a[0] - b[0]).map(e => e.join() + ';').join(''))]; }
    assert.deepEqual(count, b.count, 'сколько каких блоков'); assert.deepEqual(layers, b.layers, 'каждая клетка');
    for (const [k, d] of w.data) data.push([k, d.id.replace('minecraft:', ''), d.LootTable ? 'minecraft:' + d.LootTable : '', d.LootTableSeed ?? '0']); for (const m of w.mobs) mobs.push([m.type.replace(/^(minecraft:)?/, 'minecraft:'), m.x, m.y, m.z, m.loot ? 'minecraft:' + m.loot.table : '', m.loot?.seed ?? '0']);
    assert.deepEqual(data.filter(d => d[2]).sort(), b.data.filter((d: any) => d[2]).sort(), 'сундуки'); const once = (l: any[]) => l.sort().filter((m, i) => !i || m[0] !== 'minecraft:allay' || m.join() !== l[i - 1].join()); assert.deepEqual(once(mobs), once(b.mobs), 'жильцы'); // число тихонь — из случайного мира
  });
});

test('в готовых кусках постройки целые: блоки, сундуки, жильцы, карта на клад; порядок не важен', async t => {
  const seed = BigInt(g.seed); let e: Endless, p: Places; try { e = await Endless.load(seed, gameFile); p = await Places.load(seed, gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const w = new World(); w.load({ pal: [], c: [], h: [-64, 319] }); const done = new Map<string, Tile>(), tile = async (x: number, z: number) => { const k = x + ',' + z; if (!done.has(k)) { const q = await e.tile(x, z); done.set(k, q); w.putChunk(q.pal, q.data); } return done.get(k)!; };
  const l = await Lands.load(seed, gameFile), seen: string[] = []; for (const b of [...g.builds, posts.builds[1]].filter((b: any) => /^(mineshaft|pillager_outpost|buried_treasure|ruined_portal|shipwreck_beached|swamp_hut)$/.test(b.kind))) { const s = (await p.at(b.chunk[0], b.chunk[1])).find(s => s.kind === b.kind)!, [x0, , z0, x1, , z1] = b.box.map((v: number) => v >> 6); let n = 0, bad = 0, ms = 0; const mobs: any[] = [], bes = new Map<string, any>();
    if (b.kind.startsWith('mineshaft')) { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const t0 = performance.now(), q = await tile(x, z); ms = Math.max(ms, performance.now() - t0); mobs.push(...q.mobs ?? []); for (const [k, v] of q.bes) bes.set(k, v); }
      const [spot] = b.data[0]; assert.equal(bes.get(spot)?.id, 'minecraft:mob_spawner'); assert.equal(mobs.filter(m => m.type === 'chest_minecart').length >= b.mobs.length, true); for (const m of b.mobs) assert.ok(mobs.some(q => q.x === m[1] && q.z === m[3] && q.loot.seed === m[5]), 'вагонетка ' + m); seen.push(`${b.kind} ${Math.round(ms)}`); continue; }
    const all = await around(async (x, z) => l.chunk(x, z, await p.beard(x, z)), (b.box[0] >> 4) - 1, (b.box[2] >> 4) - 1, (b.box[3] >> 4) + 1, (b.box[5] >> 4) + 1), site = new Site(landOf(p, all)); for (const _ of place(b.kind, seed, s.again(), site));
    for (const [k, v] of site.cells) { const [x, , z] = k.split(',').map(Number), t0 = performance.now(), q = await tile(x >> 6, z >> 6); ms = Math.max(ms, performance.now() - t0); n++; const now = w.get(k) ?? null, rooted = now === 'minecraft:dirt' && /_log\b/.test(w.at(x, +k.split(',')[1] + 1, z) ?? '') || !v && /_leaves\b|:vine\b/.test(now ?? ''); /* деревья растут после построек: под стволом 2×2, вставшим краем на неё, — земля, в пустых клетках — ветки */ if (now !== v && !rooted && !(v && /:(stone|deepslate|granite|diorite|andesite|tuff|gravel|dirt)\b/.test(v))) { bad++; if (bad < 4) console.log(b.kind, k, v, now); } if (site.data.has(k)) { const d = q.bes.find(d => d[0] === k)?.[1]; assert.equal(d?.LootTableSeed, site.data.get(k)!.LootTableSeed, k); if (/shipwreck_map/.test(d?.LootTable ?? '')) assert.ok((d as any).treasure, 'карта ведёт на клад'); } }
    for (const m of b.mobs) assert.ok(done.get(`${Math.floor(m[1]) >> 6},${Math.floor(m[3]) >> 6}`)!.mobs!.some(q => q.x === m[1] && q.y === m[2] && q.z === m[3]), m[0]); assert.equal(bad, 0, `${b.kind}: чужих клеток ${bad} из ${n}`); seen.push(`${b.kind} ${n}`);
  }
  console.log(seen.join(', ')); const again = await Endless.load(seed, gameFile); for (const k of [...done.keys()].reverse().slice(0, 5)) { const [x, z] = k.split(',').map(Number); assert.deepEqual(await again.tile(x, z), done.get(k), k); }
});

/** земля не сверяется: клетки, где до двух биомов поровну, — игра берёт прошлый ответ */ const EVEN = new Set(['-102,-59', '-109,-55', '21,119', '904,480']);
const towns = read(new URL('villages.json', D)), camps = read(new URL('camps.json', D)), ruins = read(new URL('ruins.json', D)), cities = read(new URL('cities.json', D)), chambers = read(new URL('chambers.json', D));
for (const [title, { builds }, more] of [['деревни — как в игре: пять видов и две заброшенные, вместе с землёй, деревьями и жителями', towns, YARD], ['заброшенные лагеря — как в игре: все 18 видов, вместе с землёй, деревьями, сундуками и подушками', camps, GROVE], ['руины троп — как в игре: вместе с засыпанной землёй и находками в гравии', ruins, []], ['древний город — как в игре: вместе с пещерой, порчей, сундуками и скалком', cities, DARK], ['камеры испытаний — как в игре: завёрнуты в камень, вода внутри блоков не остаётся', chambers, []]] as [string, any, string[]][]) test(title, async t => {
  const seed = BigInt(g.seed); let l: Lands, p: Places, d: Decorator; try { l = await Lands.load(seed, gameFile); p = await Places.load(seed, gameFile); d = await Decorator.load(climateTable().biomes, gameFile, undefined, more); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const full = (s: string) => s.replace(/\[(.*)\]/, (_, q) => '[' + q.split(',').sort().join(',') + ']'), names = () => l.pal.list.map((s, i) => i === 1 ? 'minecraft:cave_air' : full(s || 'minecraft:air'));
  for (const b of builds) await t.test(`${b.kind} ${b.chunk}`, async () => {
    const s = (await p.at(b.chunk[0], b.chunk[1])).find(s => s.kind === b.kind)!, [x0, , z0, x1, , z1] = s.box.map(v => v >> 4), lands = new Map<string, Chunk>(), was = new Map<string, Uint16Array>(), at = (x: number, z: number) => lands.get(x + ',' + z)!; assert.deepEqual(s.box, b.box);
    for (let x = x0 - 2; x <= x1 + 2; x++) for (let z = z0 - 2; z <= z1 + 2; z++) { const c = l.chunk(x, z, await p.beard(x, z)); lands.set(x + ',' + z, c); was.set(x + ',' + z, c.ids.slice()); }
    let n = names(); const off: string[] = []; for (const [k, c] of lands) { const [x, z] = k.split(',').map(Number); if (!EVEN.has(k) && await p.beard(x, z) && !(await p.over(x, z, x, z)).some(o => (o.fit || o.bury) && o.kind !== b.kind) /* рядом другая: в записи её нет */ && crc32(Array.from(c.ids, v => n[v] + ';').join('')) !== b.ground[k][0]) off.push(k); }
    const data: any[] = [], mobs: any[] = []; for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const w = lay(s, new Region(seed, x, z, at), d.extra); mobs.push(...w.mobs); for (const [k, v] of w.data) data.push([k, v.id.replace('minecraft:', ''), v.LootTable ? 'minecraft:' + v.LootTable : '', v.LootTableSeed ?? '0']); }
    n = names(); const count: Record<string, number> = {}, bad: string[] = []; for (const [k, c] of lands) { const a = was.get(k)!, out: string[] = []; c.ids.forEach((v, i) => { if (n[v] !== n[a[i]]) { out.push(`${i},${n[v]};`); count[n[v]] = (count[n[v]] ?? 0) + 1; } }); const w = b.layers[k]?.all ?? [0, 0]; if (out.length !== w[0] || out.length && crc32(out.join('')) !== w[1]) bad.push(`${k}: ${out.length} вместо ${w[0]}`); }
    if (off.length) console.log('земля', off.join(' ')); if (bad.length) console.log('чанки', bad.length, bad.slice(0, 12).join('; ')); assert.deepEqual(count, b.count, 'сколько каких блоков'); assert.deepEqual([off, bad], [[], []], 'каждая клетка');
    assert.deepEqual(data.filter(d => d[2]).sort(), b.data.filter((d: any) => d[2]).sort(), 'сундуки'); assert.deepEqual(mobs.map(m => [m.type, m.x, m.y, m.z].join()).sort(), b.mobs.map((m: any) => [m[0].replace('minecraft:', ''), m[1], m[2], m[3]].join()).sort(), 'жители');
  });
});

const forts = existsSync(new URL('strongholds.json', D)) ? read(new URL('strongholds.json', D)) : { builds: [] };
test('крепость в готовых кусках: комната портала цела, руды в ней нет, рассадник и сундуки на месте', async t => {
  const seed = BigInt(g.seed); let e: Endless, p: Places; try { e = await Endless.load(seed, gameFile); p = await Places.load(seed, gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const s = (await p.at(88, -54)).find(s => s.kind === 'stronghold')!, w = new World(); w.load({ pal: [], c: [], h: [-64, 319] }); const site = new Site({ min: -63, empty: -64, sea: 63, top: () => 60, at: () => 'minecraft:stone' }), bes = new Set<string>(); for (const _ of place('stronghold', seed, s.pieces, site));
  for (const x of [21, 22]) for (const z of [-15, -14]) { const q = await e.tile(x, z); w.putChunk(q.pal, q.data); for (const [k] of q.bes) bes.add(k); }
  let n = 0; for (let x = 1402; x <= 1412; x++) for (let y = -19; y <= -12; y++) for (let z = -916; z <= -901; z++) { const k = `${x},${y},${z}`, was = site.cells.get(k), now = w.get(k) ?? null; if (!was) assert.equal(now, null, k); else if (/end_portal_frame|spawner|lava/.test(was)) { assert.equal(now?.split('[')[0], was.split('[')[0], k); n++; } }
  assert.equal(n, 12 + 1 + 15); assert.ok([...bes].some(k => site.data.get(k)?.spawn === 'silverfish'));
});

test('крепости с порталом Края — как в игре: вместе с засыпанной землёй, пещерами и сундуками', async t => {
  assert.ok(forts.builds.length, 'нет записи'); const seed = BigInt(g.seed); let l: Lands, p: Places; try { l = await Lands.load(seed, gameFile); p = await Places.load(seed, gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const full = (s: string) => s.replace(/\[(.*)\]/, (_, q) => '[' + q.split(',').sort().join(',') + ']');
  for (const b of forts.builds) await t.test(`${b.kind} ${b.chunk}`, async () => {
    const s = (await p.at(b.chunk[0], b.chunk[1])).find(s => s.kind === b.kind)!, [x0, , z0, x1, , z1] = s.box.map(v => v >> 4), lands = await around(async (x, z) => l.chunk(x, z, await p.beard(x, z)), x0 - 2, z0 - 2, x1 + 2, z1 + 2), n = l.pal.list.map((s, i) => i === 1 ? 'minecraft:cave_air' : full(s || 'minecraft:air')); assert.deepEqual(s.box, b.box);
    const off = [...lands].filter(([k, c]) => !EVEN.has(k) && crc32(Array.from(c.ids, v => n[v] + ';').join('')) !== b.ground[k][0]).map(([k]) => k), w = new Site(landOf(p, lands)); for (const _ of place(b.kind, seed, s.pieces, Object.assign(w, { settle() {} }))); // подгонки под соседей в записи нет
    const count: Record<string, number> = {}, cells = new Map<string, [number, string][]>(); for (const [k, v] of w.cells) { const [x, y, z] = k.split(',').map(Number), q = (x >> 4) + ',' + (z >> 4), c = lands.get(q)!, i = c.index(x, y, z), now = v ? full(v) : w.cave.has(k) ? 'minecraft:cave_air' : 'minecraft:air'; if (n[c.ids[i]] === now) continue; count[now] = (count[now] ?? 0) + 1; const a = cells.get(q); if (a) a.push([i, now]); else cells.set(q, [[i, now]]); }
    const bad = [...new Set([...cells.keys(), ...Object.keys(b.layers)])].filter(k => { const a = (cells.get(k) ?? []).sort((a, b) => a[0] - b[0]), q = b.layers[k]?.all ?? [0, 0]; return a.length !== q[0] || a.length && crc32(a.map(e => e.join() + ';').join('')) !== q[1]; });
    console.log(`${b.chunk}: частей ${s.pieces.length}, чанков ${lands.size}, клеток ${w.cells.size}`); if (off.length || bad.length) console.log('земля', off.join(' '), 'чанки', bad.join(' ')); assert.deepEqual(count, b.count, 'сколько каких блоков'); assert.deepEqual([off, bad], [[], []], 'каждая клетка');
    assert.deepEqual([...w.data].filter(([, d]) => d.LootTable).map(([k, d]) => [k, 'chest', 'minecraft:' + d.LootTable, d.LootTableSeed]).sort(), b.data.filter((d: any) => d[2]).sort(), 'сундуки');
  });
});
