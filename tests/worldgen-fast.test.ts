// Быстрый счёт плотности (WebAssembly) против прежнего кода: те же числа до последнего знака, и память не растёт
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Endless, Lands } from '../src/core/worldgen/endless.ts';
import { alloc, ours, used, W, without } from '../src/core/worldgen/fast.ts';
import { useDecor } from '../src/core/worldgen/decorFast.ts';
import { R } from '../src/core/worldgen/rust.ts';
import { gameFile } from './worldgenData.ts';

const load = () => Endless.load(20261225n, gameFile).catch(e => { console.error(String(e)); return null; });
const sum = (r: any) => createHash('md5').update(JSON.stringify([r.pal, r.data, r.area])).digest('hex');
test('участки земли — те же, что прежним кодом; память занята один раз', async t => {
  const a = await load(); if (!a) return t.skip('нет сети'); const d = useDecor(null); useDecor(d); assert.ok(W && R && d, 'модули запустились'); const at = [[3, -2], [4, -2], [-20, 31], [90, 7]];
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
test('в памяти модуля кончилось место — земля та же', async t => { // буферы чанка уже в памяти модуля, а новым числам (порогам, октавам) места нет
  const a = await Lands.load(5n, gameFile).catch(e => { console.error(String(e)); return null; }); if (!a) return t.skip('нет сети'); const b = await Lands.load(5n, gameFile), at = (i: number) => [40 + i % 5, 7 + Math.floor(i / 5)] as const;
  const right = await without(async () => { const l: string[][] = []; for (let i = 0; i < 15; i++) l.push([...b.chunk(...at(i)).ids].map(v => b.pal.list[v])); for (let i = 0; i < 15; i++) a.chunk(90 + i, 3); return l; });
  for (let n = 1 << 20; n >= 4; n >>= 1) while (ours(alloc(n))); for (const [i, l] of right.entries()) { const c = a.chunk(...at(i)); assert.equal(c.ids.findIndex((v, k) => c.pal.list[v] !== l[k]), -1, 'чанк ' + at(i)); }
});
