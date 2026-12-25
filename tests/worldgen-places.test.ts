// Где в мире постройки — против записи игры (places.json): три числа мира, круг в 120 чанков, каждая с коробкой и частями
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32 } from 'node:zlib';
import { Site, place } from '../src/core/structure/list.ts';
import { around, landOf, split } from '../src/core/worldgen/built.ts';
import type { Chunk } from '../src/core/worldgen/chunk.ts';
import { Lands } from '../src/core/worldgen/endless.ts';
import { Places } from '../src/core/worldgen/places.ts';
import { D, gameFile, read } from './worldgenData.ts';

const g = read(new URL('places.json', D)), ours = /^(buried_treasure|desert_pyramid|igloo|jungle_pyramid|mineshaft|ocean_ruin|ruined_portal|shipwreck|swamp_hut)/;
for (const [seed, list] of Object.entries(g.seeds) as [string, any[]][]) test('места построек — как в игре, число мира ' + seed, async t => {
  let p: Places; try { p = await Places.load(BigInt(seed), gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const want = list.filter(l => ours.test(l[0])).map(l => JSON.stringify(l)).sort(), got: string[] = [], R = 120, t0 = performance.now();
  for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) for (const s of await p.at(x, z)) got.push(JSON.stringify([s.kind, x, z, s.box, s.pieces.length, crc32(s.pieces.map(q => `[${q.box.join(',')}];`).join(''))]));
  got.sort(); console.log(`${seed}: ${got.length} построек, ${Math.round(performance.now() - t0)} мс`);
  const w = new Set(want), h = new Set(got), miss = want.filter(x => !h.has(x)), extra = got.filter(x => !w.has(x)); if (miss.length + extra.length) console.log('нет', miss.length, miss.slice(0, 12), '\nлишние', extra.length, extra.slice(0, 12));
  assert.deepEqual(got, want);
});

test('блоки построек на настоящей земле — как в игре: 13 видов', async t => {
  const seed = BigInt(g.seed); let l: Lands, p: Places; try { l = await Lands.load(seed, gameFile); p = await Places.load(seed, gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const lands = new Map<string, Chunk>(), get = async (x: number, z: number) => { const k = x + ',' + z; let c = lands.get(k); if (!c) lands.set(k, c = l.chunk(x, z)); return c; }, full = (s: string) => s.replace(/\[(.*)\]/, (_, q) => '[' + q.split(',').sort().join(',') + ']');
  for (const b of g.builds) await t.test(b.kind, async () => {
    const s = (await p.at(b.chunk[0], b.chunk[1])).find(s => s.kind === b.kind)!, [x0, , z0, x1, , z1] = s.box.map(v => v >> 4), ground = await around(get, x0 - 1, z0 - 1, x1 + 1, z1 + 1), w = new Site(landOf(p, ground)), parts = s.again();
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) for (const _ of place(b.kind, seed, parts, w, [x, z])); // без подгонки под соседей: в записи её нет
    const cells = new Map<string, [number, string][]>(), count: Record<string, number> = {}, data: any[] = [], mobs: any[] = [];
    for (const [cx, q] of split(s, w)) for (const [x, y, z, st] of q.cells) { const c = ground.get(cx)!, was = c.pal.list[c.idAt(x, y, z)] || 'minecraft:air', now = full(st ?? 'minecraft:air'); if (full(was) === now) continue; count[now] = (count[now] ?? 0) + 1; const k = cx + '|' + y, a = cells.get(k); const e: [number, string] = [(z & 15) << 4 | x & 15, now]; if (a) a.push(e); else cells.set(k, [e]); }
    const layers: any = {}; for (const [k, a] of cells) { const [c, y] = k.split('|'); (layers[c] ??= {})[y] = [a.length, crc32(a.sort((a, b) => a[0] - b[0]).map(e => e.join() + ';').join(''))]; }
    assert.deepEqual(count, b.count, 'сколько каких блоков'); assert.deepEqual(layers, b.layers, 'каждая клетка');
    for (const [k, d] of w.data) data.push([k, d.id.replace('minecraft:', ''), d.LootTable ? 'minecraft:' + d.LootTable : '', d.LootTableSeed ?? '0']); for (const m of w.mobs) mobs.push([m.type.replace(/^(minecraft:)?/, 'minecraft:'), m.x, m.y, m.z, m.loot ? 'minecraft:' + m.loot.table : '', m.loot?.seed ?? '0']);
    assert.deepEqual(data.filter(d => d[2]).sort(), b.data.filter((d: any) => d[2]).sort(), 'сундуки'); assert.deepEqual(mobs.sort(), b.mobs.sort(), 'жильцы');
  });
});
