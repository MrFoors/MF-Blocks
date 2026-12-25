// Формула плотности против чисел, записанных игрой (real-mixed.json, density: 27 частей в восьми точках девяти чанков)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Density } from '../src/core/worldgen/density.ts';
import { md5 } from '../src/core/worldgen/md5.ts';
import { D, gameFile, read } from './worldgenData.ts';

test('md5 — как у node', () => { for (const s of ['', 'octave_-7', 'minecraft:continentalness', 'a'.repeat(55)]) assert.equal(md5(s).map(v => v.toString(16).padStart(16, '0')).join(''), createHash('md5').update(s).digest('hex')); });
test('все части формулы — как в игре', async t => {
  const g = read(new URL('real-mixed.json', D)), parts = Object.keys(g.chunks[0].density).filter(k => k !== 'at'); let d: Density;
  try { d = await Density.load(BigInt(g.seed), parts.map(p => 'overworld/' + p), p => gameFile('worldgen/' + p)); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const bad: string[] = []; let exact = 0, all = 0;
  for (const c of g.chunks) for (const p of parts) (c.density.at as number[][]).forEach(([x, y, z], i) => { const v = d.value('overworld/' + p, x, y, z), w = Math.fround(c.density[p][i]); d.reset(); all++; if (v === w) exact++; else if (!(Math.abs(v - w) <= 2e-6 * Math.max(1, Math.abs(w)))) bad.push(`${p} ${x},${y},${z}: ${v} ≠ ${w}`); });
  console.log(`# точно ${exact} из ${all}`); assert.deepEqual(bad, []); // точка у игры считается чуть иначе, чем объём: последний знак может отличаться. Клетки сверяются точно — worldgen-real
});
