// Земля с биомами против записи игры (real-biomes.json): 28 чанков, где есть все виды поверхности, — биомы, толща, материал, туннели, подземные украшения.
// Бывает, что до двух биомов одинаково близко. Игра тогда берёт найденное прошлым поиском: итог зависит от того, что считалось раньше, и меняется даже внутри одной клетки 4×4×4.
// У нас выбор всегда один. Таких чанков в записи четыре (TIES); в двух это видно по блокам — там запись лежит между нашими двумя вариантами
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { Climate } from '../src/core/worldgen/climate.ts';
import { climateTable } from '../src/core/worldgen/climateTable.ts';
import { Chunk, Region } from '../src/core/worldgen/chunk.ts';
import { Lands } from '../src/core/worldgen/endless.ts';
import { Decorator, UNDER } from '../src/core/worldgen/features.ts';
import { Terrain } from '../src/core/worldgen/terrain.ts';
import { D, gameFile, placedOf, read, sums } from './worldgenData.ts';

const g = read(new URL('real-biomes.json', D)), cl = read(new URL('_climate.json', D)), T = climateTable(), files = (p: string) => gameFile('worldgen/' + p), plain = (o: any) => JSON.parse(JSON.stringify(o));
/** чанк → какой биом на какой сменить, чтобы получить второй вариант */ const TIES: Record<string, [from: string, to: string, column?: number, height?: number]> = { '195,-213': ['', ''], '57,-135': ['', ''], '0,87': ['jungle', 'desert', 1], '-54,9': ['sulfur_caves', 'savanna', 10, 11] };
type Six = [number, number, number, number, number, number];

test('климат и биом в 2000 точках, точка появления — как в игре', async t => {
  const k = new Climate(T); let w: Terrain; try { w = await Terrain.load(BigInt(g.seed), files, Climate.parts as any); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  for (const [x, y, z, want, b] of cl.spots) { assert.deepEqual(k.numbers(w.density, x, y, z), want, `${x},${y},${z}`); w.density.reset(); assert.equal(T.biomes[k.find(...want as Six)], T.biomes[b], `${x},${y},${z}`); }
  for (const [s, x, z] of cl.spawn) { const q = await Terrain.load(BigInt(s), files); assert.deepEqual(Climate.spawn(q.density, q.settings.spawn_target), [x, z], `число мира ${s}`); }
});
test('биомы, толща, поверхность, туннели и украшения — как в игре, 28 чанков', async t => {
  let l: Lands, dec: Decorator; try { l = await Lands.load(BigInt(g.seed), gameFile); dec = await Decorator.load(T.biomes, gameFile, UNDER); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  let ms = 0, n = 0; const diff: string[] = [];
  for (const rec of g.chunks) {
    const [x, z] = rec.chunk, name = `${x},${z}`, st: any = {}, tie = TIES[name], t0 = performance.now();
    const c = l.chunk(x, z, undefined, (s, c) => { if (s !== 'biomes') st[s] = plain(sums(c)); }); ms += performance.now() - t0; n++; if (tie?.[0]) { // второй вариант: запись — между ними
      l.chunk(x, z, undefined, (s, c) => { if (s === 'biomes') { const q = c.zones!, [a, b] = [q.names.indexOf(tie[0]), q.names.indexOf(tie[1])]; q.ids.forEach((v, i) => { if (v === a && Math.floor(i / 96) === tie[2] && (tie[3] === undefined || i % 96 === tie[3])) q.ids[i] = b; }); return; }
        const p = st[s].count, o = sums(c).count, r = rec[s].count; for (const b of new Set([...Object.keys(p), ...Object.keys(o), ...Object.keys(r)])) { const l = [p[b] ?? 0, o[b] ?? 0], v = r[b] ?? 0; if (v < Math.min(...l) || v > Math.max(...l)) diff.push(`${name} ${s} ${b}: ${l} — ${v}`); } }); continue; }
    const q = c.zones!; if (!tie) { const count: Record<string, number> = {}; let crc = 0, i = 0; for (let y = 0; y < 96; y++) for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { const v = q.names[q.ids[((b + 1) * 6 + a + 1) * 96 + y]]; count[v] = (count[v] ?? 0) + 1; crc = crc32(i++ + ',' + v + ';', crc); } assert.deepEqual({ count, sum: crc }, rec.biomes, `${name}: биомы`); }
    for (const s of ['fill', 'surface', 'carve']) try { assert.deepEqual(st[s], rec[s]); } catch { diff.push(`${name} ${s}`); }
  }
  assert.deepEqual(diff, []);
  const all = new Map<string, Chunk>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = all.get(k); if (!c) all.set(k, c = l.chunk(x, z)); return c; };
  for (const { chunk: [cx, cz], placed } of g.chunks) { if (TIES[`${cx},${cz}`]) continue; const r = new Region(BigInt(g.seed), cx, cz, chunk), got = placedOf(dec, r, [...r.near], l.pal, chunk); try { assert.deepEqual(got, placed); } catch { diff.push(`${cx},${cz} украшения: ` + got.filter((q: any, i: number) => JSON.stringify(q) !== JSON.stringify(placed[i])).slice(0, 3).map((q: any) => q[0]).join()); } }
  assert.deepEqual(diff, []); console.log(`# ${Math.round(ms / n)} мс на чанк вместе со сверкой`);
});
