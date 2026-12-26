// Структуры (docs/structures.md): наша сборка и постановка против записи игры (Actions «Структуры» → data/game/26.3/structures)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KINDS, Site, assemble, gather, place, type Files, type Land } from '../src/core/structure/list.ts';
import { portions } from '../src/core/structure/portions.ts';
import { state } from '../src/core/structure/site.ts';
import { setBlocks } from '../src/core/world/blocks.ts';
import { load } from '../tools/gamedata.ts';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
import { raise, type Raised } from '../src/core/structure/raise.ts';
import { rotate } from '../src/core/structure/turn.ts';
import { slotsOf } from '../src/core/world/containers.ts';
import { gameFile } from './worldgenData.ts';
import { chest, lootTable } from '../src/core/structure/chest.ts';
import { GameRandom } from '../src/core/random.ts';
import { XoroRandom, chunkRandom, legacyAt, regionRandom, startRandom } from '../src/core/structure/random.ts';

// свойства блоков — из данных игры (как в браузере из файлов игры)
const g0 = load(new URL('..', import.meta.url).pathname), B: Parameters<typeof setBlocks>[0] = {};
for (const b of g0.blocks) B[b.name.slice(10)] = { props: b.props || {}, def: Object.fromEntries((g0.states.props[b.default] || '').split(',').filter(Boolean).map((p: string) => p.split('='))) };
setBlocks(B, Object.keys(B), 5000);

const D = new URL('../data/game/26.3/structures/', import.meta.url), rec = (n: string) => JSON.parse(readFileSync(new URL(n + '.json', D), 'utf8'));

test('случайные числа — как в игре', () => {
  const R = rec('_random'), seed = BigInt(R.seed);
  const draws = (r: GameRandom | XoroRandom) => Array.from({ length: 3 }, () => [r.int(10), r.int(16), r.float(), r.double(), r.long(), r.bool(), r.gauss()]).flat();
  const same = (n: string, r: GameRandom | XoroRandom) => draws(r).forEach((v, i) => { const w = R[n][i];
    assert.ok(typeof v === 'bigint' ? v === BigInt(w) : typeof v === 'boolean' ? v === w : i % 7 === 2 ? v === Math.fround(+w) : v === +w, `${n}[${i}]: ${v} — в игре ${w}`); });
  same('legacy', new GameRandom(seed));
  same('legacyAt', legacyAt(new GameRandom(seed).long(), -7, 70, 123));
  same('xoroshiro', new XoroRandom(seed));
  same('xoroshiroAt', new XoroRandom(seed).positional().at(-7, 70, 123));
  same('start', startRandom(seed, -5, 9));
  same('region', regionRandom(seed, -5, 9));
  same('chunk', chunkRandom(seed, -5, 9, 4, 3));
});

// ─── постройки ───
type Scene = { structure: string, chunk: [number, number], ground: [string, number][], steps?: [number, number], /** Незер: дно мира 0, море лавы 32 */ nether?: boolean, /** биом (равнины) — от него холод */ biome?: string };
/** земля сцены — так же, как у записывателя (StructuresDump.Ground): слои от y = −64, ступеньки mod 4 */
function land(sc: Scene): Land {
  const col = sc.ground.flatMap(([s, n]) => Array<string>(n).fill(state(s.replace(/\[.*/, ''), Object.fromEntries((/\[(.*)\]/.exec(s)?.[1] ?? '').split(',').filter(Boolean).map(p => p.split('=')))))), first = sc.ground[0][1];
  const lo = sc.nether ? 0 : -64, up = (x: number, z: number) => sc.steps ? ((Math.floor(x / sc.steps[0]) + Math.floor(z / sc.steps[1])) % 4 + 4) % 4 : 0;
  return { min: lo + 1, empty: lo, sea: sc.nether ? 32 : 63, cold: () => /snowy|frozen/.test(sc.biome ?? ''), top: (x, z) => lo + col.length + up(x, z) - 1, at: (x, y, z) => { let i = y - lo; const u = up(x, z); if (i >= first) i = Math.max(first - 1, i - u); return i < 0 || col[i] === 'minecraft:air' ? undefined : col[i]; } };
}
const sorted = (s: string) => s.replace(/\[(.*)\]/, (_, p) => '[' + p.split(',').sort().join(',') + ']');

/** файлы игры — в репозитории их нет: скачать оттуда же, откуда берёт сайт, и держать во временной папке; сети нет — null, тест пропускается */
async function files(kind: string): Promise<Files | null> {
  const dir = join(tmpdir(), 'mf-blocks-26.3-data');
  const get = async (path: string) => { const f = join(dir, path.replaceAll('/', '_')); if (!existsSync(f)) { const r = await fetch('https://raw.githubusercontent.com/misode/mcmeta/26.3-data/data/minecraft/' + path); if (!r.ok) throw new Error(path + ' ' + r.status); mkdirSync(dir, { recursive: true }); writeFileSync(f, Buffer.from(await r.arrayBuffer())); } const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  try { return await gather(kind, get);
  } catch (e) { console.error('файлы игры не скачались — ' + kind + ' не сверяется:', String(e)); return null; }
}

for (const f of readdirSync(new URL('./structures/', import.meta.url)).sort()) {
  const n = f.replace('.json', ''), sc: Scene = JSON.parse(readFileSync(new URL('./structures/' + f, import.meta.url), 'utf8')), kind = sc.structure.slice(10);
  if (KINDS[kind]) test('как в игре: ' + n, async t => {
    const fs = await files(kind); if (!fs) return t.skip('нет сети');
    const g = rec(n), seed = BigInt(g.seed), l = land(sc), w = new Site(l), p = assemble(kind, seed, ...sc.chunk, fs, l);
    assert.deepEqual([KINDS[kind].step, KINDS[kind].index], [g.step, g.index], 'место в очереди');
    assert.deepEqual(p.map(q => q.box), g.pieces.map((q: any) => q.BB), 'части');
    for (const _ of place(kind, seed, p, w));
    assert.deepEqual(p.map(q => q.box), g.placed.map((q: any) => q.BB), 'части на земле');
    // блоки: что изменилось против земли — счёт по видам, потом суммы слоёв
    const full = new Map<string, boolean>(), air = (x: number, y: number, z: number) => { const a = [x, y, z].map(v => v >> 4), k = a.join(); let v = full.get(k); if (v === undefined) { v = false; for (let i = 0; i < 4096 && !v; i++) v = !!w.get(a[0] * 16 + (i & 15), a[1] * 16 + (i >> 8), a[2] * 16 + (i >> 4 & 15)); full.set(k, v); } return v ? 'minecraft:cave_air' : 'minecraft:air'; }; // куб 16×16×16 без блоков игра читает как просто воздух
    const count: Record<string, number> = {}, by = new Map<string, [number, number, number, string][]>();
    for (const [k, v] of w.cells) { const [x, y, z] = k.split(',').map(Number), s = v ? sorted(v) : w.cave.has(k) ? air(x, y, z) : 'minecraft:air', o = l.at(x, y, z); if (s === (o ? sorted(o) : 'minecraft:air')) continue;
      count[s] = (count[s] ?? 0) + 1; const q = `${x >> 4},${z >> 4}/${y}`; by.set(q, [...by.get(q) ?? [], [x, y, z, s]]); }
    assert.deepEqual(count, { ...g.count }, 'счёт блоков');
    const sums: Record<string, Record<string, number[]>> = {};
    for (const [q, list] of by) { const [c, y] = q.split('/'); list.sort((a, b) => a[2] - b[2] || a[0] - b[0]); (sums[c] ??= {})[y] = [list.length, crc32(list.map(([x, y, z, s]) => `${x},${y},${z},${s};`).join(''))]; }
    assert.deepEqual(sums, g.layers, 'каждая клетка');
    // данные блоков: сундук — таблица, число и вещи по слотам; остальные — что лежит внутри
    const items = (l: any[]) => (l ?? []).map(i => [Number(i.Slot), i.id, Number(i.count ?? 1), i.components ?? {}]).sort((a, b) => a[0] - b[0]);
    const mine = [...w.data].map(([k, d]) => ({ pos: k.split(',').map(Number), id: d.id, ...(d.LootTable ? { table: 'minecraft:' + d.LootTable, seed: d.LootTableSeed, items: items(chest(fs.loot[d.LootTable], BigInt(d.LootTableSeed!), undefined, slotsOf(w.cells.get(k)) || 27)) } : { items: items(d.item ? [{ Slot: 0, ...d.item }] : d.Items ?? []) }), ...(d.spawn || d.SpawnData ? { spawn: d.SpawnData?.entity?.id ?? 'minecraft:' + d.spawn } : {}) }));
    const game = g.data.map((d: any) => ({ pos: d.pos, id: d.id, ...(d.table ? { table: d.table, seed: d.lootSeed } : {}), ...(d.spawn ? { spawn: d.spawn } : {}), items: items((d.items ?? []).map((i: any) => ({ Slot: i.slot, ...i.item }))) }));
    const by3 = (a: any, b: any) => a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0] || a.pos[2] - b.pos[2];
    assert.deepEqual(mine.sort(by3), game.sort(by3), 'сундуки и данные');
    for (const d of g.data) if (d.withMap) { // клад в мире есть: в сундуке карта, остальные вещи — в других слотах
      const got = items(chest(fs.loot[d.table.slice(10)], BigInt(d.lootSeed), { x: 5, z: -9, map: 0 })), map = got.find(i => i[1] === 'minecraft:buried_treasure_map'); // в руинах карта выпадает не всегда — тогда её нет и в записи
      if (map) assert.deepEqual(map[3]['minecraft:map_decorations'], { '+': { type: 'minecraft:red_x', x: 5, z: -9, rotation: 180 } }); for (const i of got) if (/_map$/.test(i[1])) delete i[3]['minecraft:map_decorations'];
      assert.deepEqual(got, items(d.withMap.map((i: any) => ({ Slot: i.slot, ...i.item }))), 'сундук с картой'); }
    // мобы: кто, где, куда смотрит, профессия
    const near = (v: number) => Math.round(v * 1e4) / 1e4, turn = (a: number) => near(((a % 360) + 360) % 360), vil = (v: any) => v ? [v.type, v.job, v.rank] : null, short = (v: string) => v.replace('minecraft:', '');
    const once = (id: (m: any) => string) => (m: any, i: number, l: any[]) => !/allay/.test(id(m)) || l.findIndex(q => id(q) === id(m)) === i; // сколько тихонь в клетке, игра решает случайным мира — сверяем, где они
    assert.deepEqual(w.mobs.filter(once(m => m.type + m.x + ',' + m.y + ',' + m.z)).map(m => [m.type, near(m.x), near(m.y), near(m.z), turn(m.yaw), vil(m.vil), ...(m.loot ? ['minecraft:' + m.loot.table, m.loot.seed, items(chest(fs.loot[m.loot.table], BigInt(m.loot.seed)))] : [])]),
      g.mobs.filter(once((m: any) => m.id + m.Pos.join())).map((m: any) => [m.id === 'minecraft:zombie_nautilus' ? 'drowned' : m.id.slice(10), /* утопленник с трезубцем бывает верхом: снаряжение в игре случайное, у нас он сам по себе */ ...m.Pos.map(near), turn(m.Rotation[0]), m.VillagerData ? [short(m.VillagerData.type), short(m.VillagerData.profession), m.VillagerData.level ?? 1] : null, ...(m.table ? [m.table, m.lootSeed, items(m.items.map((i: any) => ({ Slot: i.slot, ...i.item })))] : [])]), 'мобы');
  });
}

// ─── в мире редактора ───
const flat = (n: number, y = 4) => { const w = new World(); for (let x = -n; x < n; x++) for (let z = -n; z < n; z++) { for (let h = 0; h < y; h++) w.set(`${x},${h},${z}`, 'minecraft:dirt'); w.set(`${x},${y},${z}`, 'minecraft:grass_block[snowy=false]'); } return w; };
const run = <T>(g: Generator<void, T>) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

test('поставить и отменить: блоки, жильцы и зона — одним шагом', () => {
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }); const w0 = flat(24); c.handle({ t: 'load', world: w0.dump() }); c.stop();
  const before = JSON.stringify(c.world.dump()), r = run(raise(w0, 'swamp_hut', 5n, 3, -2, true));
  c.handle({ t: 'edit', quiet: true, cells: [...r.cells, ['v:s:1', JSON.stringify(r.zone)]] }); c.stop();
  assert.equal(c.world.get('0,0,0'), 'minecraft:dirt'); assert.equal(c.world.zones.get('1')?.id, 'swamp_hut'); assert.equal((c.world.zones.get('1') as any).mobs, undefined);
  assert.deepEqual(c.sim.filter(e => !e.removed).map((e: any) => [e.type, e.skin]), [['witch', undefined], ['cat', 'all_black']]);
  const after = JSON.stringify(c.world.dump()); assert.ok(JSON.parse(after).z.length);
  c.handle({ t: 'undo' }); c.stop(); assert.equal(JSON.stringify(c.world.dump()), before); assert.equal(c.sim.filter(e => !e.removed).length, 0);
  c.handle({ t: 'redo' }); c.stop(); assert.equal(JSON.stringify(c.world.dump()), after); assert.equal(c.sim.filter(e => !e.removed).length, 2);
  assert.equal(new Set(run(raise(w0, 'swamp_hut', 5n, 9, 9, true)).cells.map(q => q[1])).size, new Set(r.cells.map(q => q[1])).size, 'то же число — та же хижина');
});

test('ровнять: на ровной земле ничего не меняет, на склоне — под домом ровно', () => {
  const w = flat(24), key = (r: { cells: unknown[] }) => JSON.stringify(r.cells);
  assert.equal(key(run(raise(w, 'swamp_hut', 5n, 0, 0, true))), key(run(raise(w, 'swamp_hut', 5n, 0, 0, false))));
  for (let x = 0; x < 24; x++) for (let z = -24; z < 24; z++) for (let h = 5; h < 5 + Math.min(12, x); h++) w.set(`${x},${h},${z}`, 'minecraft:stone'); // склон
  const r = run(raise(w, 'swamp_hut', 5n, 4, 0, true)); for (const [k, v] of r.cells) if (!k.includes(':')) v ? w.set(k, v) : w.delete(k);
  const [b] = r.boxes; for (let x = b[0]; x <= b[3]; x++) for (let z = b[2]; z <= b[5]; z++) assert.ok(w.has(`${x},${b[1] - 1},${z}`), 'земля под домом');
  for (let x = b[0]; x <= b[3]; x++) for (let z = b[2]; z <= b[5]; z++) assert.ok(!/stone|dirt|grass/.test(w.get(`${x},${b[1]},${z}`) ?? ''), 'склон не лезет в дом');
});

test('корабль, окаменелость и портал в редакторе: то же число — та же постройка на любой высоте', async t => {
  for (const kind of ['shipwreck', 'shipwreck_beached', 'nether_fossil', 'desert_pyramid', 'ocean_ruin_cold', 'ocean_ruin_warm', 'ruined_portal_desert', 'ruined_portal_jungle', 'ruined_portal_nether']) {
    const fs = await files(kind); if (!fs) return t.skip('нет сети');
    for (const n of [3n, 8n, 21n]) {
      const [a, b] = [[30, 5, 5], [47, -9, 12]].map(([y, x, z]) => { const r = run(raise(flat(40, y), kind, n, x, z, true, fs)), c: Record<string, number> = {}; for (const [k, s] of r.cells) if (s && !k.startsWith('b:')) c[s] = (c[s] ?? 0) + 1; return { c, n: r.boxes[0].map((v, i) => v - [x, y, z][i % 3]) }; });
      assert.ok(Object.keys(a.c).length); assert.deepEqual(a, b, kind + ' ' + n);
    }
  }
});

test('клад и карта: в корабле — карта к ближайшему кладу, без клада её нет', async t => {
  const tr = await files('buried_treasure'), ship = await files('shipwreck'); if (!tr || !ship) return t.skip('нет сети');
  const w = flat(40, 12); for (const y of [9, 10, 11, 12]) for (let x = -40; x < 40; x++) for (let z = -40; z < 40; z++) w.set(`${x},${y},${z}`, y < 10 ? 'minecraft:sandstone' : 'minecraft:sand');
  const put = (x: number, z: number, n: string) => { const r = run(raise(w, 'buried_treasure', 1n, x, z, true, tr)); assert.deepEqual(r.boxes, [[x, 10, z, x, 10, z]]); assert.ok(r.cells.some(([k, s]) => k === `b:${x},10,${z}` && s!.includes('heart_of_the_sea'))); return () => w.zones.set(n, r.zone); };
  const maps = () => { for (let n = 1n; ; n++) { const r = run(raise(w, 'shipwreck', n, 20, 20, true, ship)), c = r.cells.filter(([k, s]) => k.startsWith('b:') && /"minecraft:(compass|clock|paper|feather|map)"/.test(s!)); if (!c.length) continue; return c.flatMap(([, s]) => JSON.parse(s!).Items).filter((i: any) => i.id === 'minecraft:buried_treasure_map').map((i: any) => { const d = i.components['minecraft:map_decorations']['+']; return [i.components['minecraft:map_id'], d.x, d.z]; }); } };
  const near = put(15, 9, '4'), far = put(-30, -30, '2'); assert.deepEqual(maps(), []); far(); assert.deepEqual(maps(), [[2, -30, -30]]); near(); assert.deepEqual(maps(), [[4, 15, 9]]);
  assert.deepEqual(run(raise(flat(24), 'buried_treasure', 1n, 0, 0, true, tr)).cells, [], 'без камня внизу клада нет');
});

test('храм в джунглях в редакторе: задел нить — раздатчик стреляет, в сундуках и раздатчиках — вещи', async t => {
  const fs = await files('jungle_pyramid'); if (!fs) return t.skip('нет сети');
  const w = flat(24, 24), r = run(raise(w, 'jungle_pyramid', 3n, 0, 0, true, fs)); assert.equal(r.lost, false); assert.equal(run(raise(flat(24, 2), 'jungle_pyramid', 3n, 0, 0, true, fs)).lost, true);
  assert.equal(r.cells.filter(([k, s]) => k.startsWith('b:') && JSON.parse(s!).Items.every((i: any) => i.Slot < 27)).length, 4);
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }); c.handle({ t: 'load', world: w.dump() }); c.handle({ t: 'edit', quiet: true, cells: [...r.cells, ['v:s:1', JSON.stringify(r.zone)]] });
  c.tick(20); assert.equal(c.sim.length, 0, 'сама не срабатывает'); const [x, y, z] = r.cells.find(([, s]) => s?.startsWith('minecraft:tripwire['))![0].split(',').map(Number);
  c.mobs.spawn('zombie', x + .5, y, z + .5, 0); let shot = false; for (let i = 0; i < 30; i++) { c.tick(1); shot ||= c.sim.some(e => e.kind === 'arrow'); } c.stop(); assert.ok(shot, 'стрела');
});
test('пирамида в редакторе: сундуки и находки на месте, ловушка взрывается, на тонкой земле — предупреждение', async t => {
  const fs = await files('desert_pyramid'); if (!fs) return t.skip('нет сети');
  const w = flat(24, 24), r = run(raise(w, 'desert_pyramid', 3n, 0, 0, true, fs)), b = r.boxes[0], be = r.cells.filter(([k]) => k.startsWith('b:')).map(([k, s]) => [r.cells.find(q => 'b:' + q[0] === k)![1]!, JSON.parse(s!)]);
  assert.equal(r.lost, false); assert.equal(run(raise(flat(24), 'desert_pyramid', 3n, 0, 0, true, fs)).lost, true);
  assert.equal(be.filter(([s, d]) => /:chest/.test(s) && d.Items.length).length, 4); const finds = be.filter(([s]) => /:suspicious_sand/.test(s)); assert.ok(finds.length >= 6 && finds.length <= 8 && finds.every(([, d]) => d.pot.count === 1));
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }); c.handle({ t: 'load', world: w.dump() }); c.handle({ t: 'edit', quiet: true, cells: [...r.cells, ['v:s:1', JSON.stringify(r.zone)]] });
  c.tick(20); assert.equal(c.sim.length, 0, 'сама не срабатывает'); const [plate] = r.cells.find(([, s]) => s?.includes('pressure_plate'))!, [x, y, z] = plate.split(',').map(Number); assert.equal(y, b[1] - 11);
  c.mobs.spawn('zombie', x + .5, y, z + .5, 0); c.tick(10); assert.ok(c.sim.some((e: any) => e.kind === 'tnt'), 'встали на плиту — TNT горит'); c.stop();
});
test('шахта в редакторе: вагонетки с вещами появляются и пропадают с отменой, в тонкой земле — предупреждение; рельсы поворачиваются', async t => {
  for (const [a, b] of [['north_south', 'east_west'], ['east_west', 'north_south'], ['ascending_north', 'ascending_east'], ['ascending_west', 'ascending_north'], ['south_east', 'south_west'], ['south_west', 'north_west'], ['north_west', 'north_east'], ['north_east', 'south_east']]) assert.equal(rotate(state('rail', { shape: a }), 1), state('rail', { shape: b }));
  const fs = await files('mineshaft'); if (!fs) return t.skip('нет сети'); assert.equal(run(raise(flat(24, 12), 'mineshaft', 2n, 0, 0, true, fs)).lost, true);
  const w = flat(56, 80); let n = 1n, r: Raised; do r = run(raise(w, 'mineshaft', n++, 0, 0, true, fs)); while (!r.zone.mobs.length || !r.cells.some(q => q[1]?.startsWith('minecraft:spawner'))); assert.equal(r.lost, false); assert.ok(r.zone.mobs.every(m => m.items!.length));
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }); c.handle({ t: 'load', world: w.dump() }); c.stop();
  c.handle({ t: 'edit', quiet: true, cells: [...r.cells, ['v:s:1', JSON.stringify(r.zone)]] }); c.stop(); const carts = c.sim.filter((e: any) => e.type === 'chest_minecart'); assert.equal(carts.length, r.zone.mobs.length); assert.deepEqual((carts[0] as any).cont.Items, r.zone.mobs[0].items);
  c.handle({ t: 'undo' }); c.stop(); assert.equal(c.sim.length, 0);
});

test('аванпост в редакторе: зона — вся постройка с запасом, жильцы клеток, отмена убирает всё', async t => {
  const fs = await files('pillager_outpost'); if (!fs) return t.skip('нет сети');
  const w0 = flat(40, 8), c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }); c.handle({ t: 'load', world: w0.dump() }); c.stop();
  const before = JSON.stringify(c.world.dump()), r = run(raise(w0, 'pillager_outpost', 7n, 0, 0, true, fs)), hull = [0, 1, 2, 3, 4, 5].map(i => (i < 3 ? Math.min : Math.max)(...r.boxes.map(b => b[i])));
  assert.deepEqual(r.zone.boxes, [hull.map((v, i) => i < 3 ? v - 12 : v + 12)]); assert.ok(r.zone.mobs.some(m => m.type === 'iron_golem') && r.zone.mobs.some(m => m.type === 'allay'));
  c.handle({ t: 'edit', quiet: true, cells: [...r.cells, ['v:s:1', JSON.stringify(r.zone)]] }); c.stop(); assert.equal(c.sim.filter(e => !e.removed).length, r.zone.mobs.length);
  c.handle({ t: 'undo' }); c.stop(); assert.equal(JSON.stringify(c.world.dump()), before); assert.equal(c.sim.filter(e => !e.removed).length, 0);
});

test('житель в подвале иглу — как в игре: без рабочего места он сразу безработный, выпустили — нашёл котёл', async t => {
  const fs = await files('igloo'); if (!fs) return t.skip('нет сети'); const G = rec('_cellar'); assert.ok(G.ready);
  let n = 1n; while (!assemble('igloo', n, 0, 0, fs).some((p: any) => p.part === 'bottom')) n++;
  for (const open of [false, true]) {
    const w = new World(); for (let x = -12; x < 12; x++) for (let z = -12; z < 12; z++) for (let y = 0; y < 48; y++) w.set(`${x},${y},${z}`, 'minecraft:stone');
    const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }); c.handle({ t: 'load', world: w.dump() }); c.day.t = 10; c.day.run = false;
    const r = run(raise(w, 'igloo', n, 0, 0, true, fs)); c.handle({ t: 'edit', quiet: true, cells: [...r.cells.map(([k, s]): [string, string | null] => [k, open && s?.startsWith('minecraft:iron_bars') ? null : s]), ['v:s:1', JSON.stringify(r.zone)]] });
    const v = c.sim.find((e: any) => e.type === 'villager') as any; if (open) c.mobs.remove(c.sim.find((e: any) => e.type === 'zombie_villager') as any);
    const log: any[] = []; for (let i = 0; i <= 1200; i++) { if (i) c.tick(1); const q = [v.vil.job, v.vil.rank, v.vil.xp, v.vil.deals?.length ?? 0]; if (JSON.stringify(q) !== JSON.stringify(log.at(-1)?.slice(1))) log.push([i, ...q]); } c.stop();
    const want = G[open ? 'open' : 'closed']; assert.deepEqual(log.slice(0, 2), want.slice(0, 2)); assert.deepEqual(log.map(q => q.slice(1)), want.map((q: any[]) => q.slice(1)), open ? 'клетка открыта' : 'в клетке'); // когда дойдёт до места — случайно
  }
});

test('порциями — то же, что одной правкой: мир, один шаг отмены, отмена посередине, своя правка между порциями', async t => {
  const fs = await files('pillager_outpost'); if (!fs) return t.skip('нет сети');
  const w0 = flat(40, 8), fresh = () => { const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }); c.handle({ t: 'load', world: w0.dump() }); c.stop(); return c; };
  // мир без порядка палитры: он зависит от того, что встало первым
  const see = (c: Core) => JSON.stringify([[...c.world.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1), [...c.bes].sort((a, b) => a[0] < b[0] ? -1 : 1), [...c.world.zones], c.sim.filter(e => !e.removed).length]);
  const r = run(raise(w0, 'pillager_outpost', 7n, 0, 0, true, fs)), zone: [string, string | null][] = [['v:s:1', JSON.stringify(r.zone)]], list = portions(r.cells, 0, 0, zone, 300); assert.ok(list.length > 2);
  assert.deepEqual(list.flat().map(c => c[0]).sort(), [...r.cells, ...zone].map(c => c[0]).sort()); assert.equal(list.at(-1)!.at(-1)![0], 'v:s:1');
  const one = fresh(), many = fresh(), empty = see(one), put = (c: Core, i: number, id = 5) => { c.handle({ t: 'edit', quiet: true, cells: list[i], part: [id, i, list.length] }); c.stop(); };
  one.handle({ t: 'edit', quiet: true, cells: [...r.cells, ...zone] }); one.stop(); list.forEach((_, i) => put(many, i)); assert.equal(see(many), see(one)); assert.equal(many.hist.length, 1);
  for (const c of [one, many]) { c.handle({ t: 'undo' }); c.stop(); assert.equal(see(c), empty); c.handle({ t: 'redo' }); c.stop(); } assert.equal(see(many), see(one)); // «Повтор» — как у одной правки
  // «Отмена» посередине: поставленное убрано, остаток не встаёт, «Повтор» половину не вернёт
  const half = fresh(); put(half, 0); put(half, 1); half.handle({ t: 'edit', quiet: true, cells: [], part: [5, -1, list.length] }); put(half, 2); half.stop(); assert.equal(see(half), empty); assert.deepEqual([half.hist.length, half.fut.length], [0, 0]);
  // обычная отмена посередине — так же
  const back = fresh(); put(back, 0); back.handle({ t: 'undo' }); put(back, 1); back.stop(); assert.equal(see(back), empty); assert.equal(back.fut.length, 0);
  // поставил свой блок, пока идёт стройка: постройка всё равно одним шагом
  const mix = fresh(); put(mix, 0); mix.handle({ t: 'edit', cells: [['-39,9,-39', 'minecraft:stone']] }); for (let i = 1; i < list.length; i++) put(mix, i); assert.equal(mix.hist.length, 2);
  mix.handle({ t: 'undo' }); mix.handle({ t: 'undo' }); mix.stop(); assert.equal(see(mix), empty);
});
test('сундук древнего города: чара — из списка таблицы, а не любая', async () => {
  const t = await lootTable(gameFile, 'chests/ancient_city'); let sneak = 0;
  for (let i = 1n; i < 300n; i++) for (const q of chest(t, i * 7919n)) if (JSON.stringify(q.components ?? {}).includes('swift_sneak')) { sneak++; assert.match(q.id, /enchanted_book$/); } assert.ok(sneak > 20, String(sneak));
});
