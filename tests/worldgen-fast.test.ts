// Быстрый счёт плотности (WebAssembly) против прежнего кода: те же числа до последнего знака, и память не растёт
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Endless, Lands } from '../src/core/worldgen/endless.ts';
import { used, W, without } from '../src/core/worldgen/fast.ts';
import { R } from '../src/core/worldgen/rust.ts';
import { gameFile } from './worldgenData.ts';

const load = () => Endless.load(20261225n, gameFile).catch(e => { console.error(String(e)); return null; });
const sum = (r: any) => createHash('md5').update(JSON.stringify([r.pal, r.data, r.area])).digest('hex');
test('участки земли — те же, что прежним кодом; память занята один раз', async t => {
  const a = await load(); if (!a) return t.skip('нет сети'); assert.ok(W && R, 'модули запустились'); const at = [[3, -2], [4, -2], [-20, 31], [90, 7]];
  const fast: string[] = []; for (const [x, z] of at) fast.push(sum(await a.tile(x, z)));
  const was = used(); for (let i = 0; i < 4; i++) await a.tile(200 + i * 9, i * 5); assert.ok(used() < 60e6, `память выросла: ${was} → ${used()}`); console.log('занято, МБ', (used() / 1e6).toFixed(1));
  const b = (await load())!; let off = false; const slow = (x: number, z: number) => without(async () => { const r = await b.tile(x, z); off = W === null; return sum(r); });
  for (const [i, [x, z]] of at.entries()) { assert.equal(await slow(x, z), fast[i], x + ',' + z); assert.ok(off, 'считал прежний код'); }
});
test('толща и поверхность в разных биомах — те же, что прежним кодом', async t => {
  const get = () => Lands.load(777n, gameFile), a = await get().catch(e => { console.error(String(e)); return null; }); if (!a) return t.skip('нет сети'); const b = await get(), seen = new Set<string>();
  for (let i = 0; i < 80; i++) { const x = 80 + i % 10 * 97, z = 12 + Math.floor(i / 10) * 97, p = a.chunk(x, z), q = await without(async () => b.chunk(x, z)); for (const n of p.biomes) seen.add(n);
    const k = p.ids.findIndex((v, i) => p.pal.list[v] !== q.pal.list[q.ids[i]]); assert.equal(k, -1, `чанк ${x}, ${z}, клетка ${k}`); assert.deepEqual(p.marks, q.marks); }
  assert.ok(seen.size > 25, 'мало биомов: ' + seen.size);
});
test('в памяти модуля кончилось место — земля та же', async t => { // пятый мир подряд в одном потоке: числа уже не помещаются, часть считает прежний код
  let was = ''; for (let n = 0; n < 5; n++) { const l = await Lands.load(20261225n, gameFile).catch(e => { console.error(String(e)); return null; }); if (!l) return t.skip('нет сети'); const h = createHash('md5');
    for (let i = 0; i < 100; i++) { const c = l.chunk(80 + i % 20, 12 + Math.floor(i / 20)); h.update(Array.from(c.ids, v => c.pal.list[v]).join()); } const now = h.digest('hex'); if (was) assert.equal(now, was, 'мир ' + n); was = now; }
});
