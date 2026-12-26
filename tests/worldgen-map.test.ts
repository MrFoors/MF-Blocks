// Карта биомов большой области против записи игры (map.json): три мира, 16×16 км с шагом 64, на поверхности и под землёй.
// Отсюда же видно соседство: раз карты совпали, то и холодное с жарким граничит ровно там, где в игре
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Climate } from '../src/core/worldgen/climate.ts';
import { climateTable } from '../src/core/worldgen/climateTable.ts';
import { volume } from '../src/core/worldgen/density.ts';
import { Terrain } from '../src/core/worldgen/terrain.ts';
import { D, gameFile, read } from './worldgenData.ts';

type Six = [number, number, number, number, number, number];
const g = read(new URL('map.json', D)), T = climateTable(), files = (p: string) => gameFile('worldgen/' + p), whole = (v: number) => Math.trunc(Math.fround(v * 10000)) + 0;
/** «буква» или «буква + сколько» → номера биомов */
const row = (s: string) => [...s.matchAll(/(\D)(\d*)/g)].flatMap(([, c, n]) => { const k = c >= 'а' ? c.charCodeAt(0) - 0x430 + 52 : c >= 'a' ? c.charCodeAt(0) - 97 : c.charCodeAt(0) - 65 + 26; return Array<string>(+n || 1).fill(g.biomes[k]); });
const far = (at: number[], b: string) => Math.min(...T.rows.filter(r => T.biomes[r[13]] === b).map(r => { let d = 0; for (let i = 0; i < 6; i++) { const v = Math.max(at[i] - r[i * 2 + 1], r[i * 2] - at[i], 0); d += v * v; } return d; }));

for (const { seed, y, rows } of g.maps) test(`карта биомов: мир ${seed}, высота ${y}`, async t => {
  let w: Terrain; try { w = await Terrain.load(BigInt(seed), files, Climate.parts as any); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const n = g.half * 2, from = -g.half * g.map, k = new Climate(T), p = Climate.parts.map(q => w.density.sample(q, volume(n, 1, n, from, y, from, g.map, 1, g.map))), bad: string[] = []; let ties = 0; assert.equal(rows.length, n);
  rows.forEach((s: string, z: number) => { const l = row(s); assert.equal(l.length, n); l.forEach((want, x) => { const at = p.map(q => whole(q[z * n + x])) as Six, got = T.biomes[k.find(...at)]; if (got === want) return; if (far(at, want) === far(at, got)) { ties++; return; } bad.push(`${from + x * g.map}, ${from + z * g.map}: у нас ${got}, в игре ${want}`); }); });
  assert.deepEqual(bad.slice(0, 10), [], `не совпало точек: ${bad.length}`); console.log(`# точек ${n * n}, поровну до двух биомов: ${ties}`);
});
